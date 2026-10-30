import requests
import json
from typing import Generator
import re
import traceback
import dotenv
import os

# загружаем ключ из .env
dotenv.load_dotenv()
openkey = os.getenv("OpenAI_API_KEY")


class AIAgent():
    """Класс для запросов к ИИ через OpenRouter.
    Поддерживает ответ стримингом и обычный ответ строкой."""

    # адрес API OpenRouter
    URL = "https://openrouter.ai/api/v1/chat/completions"

    # псевдонимы моделей и их реальные названия
    MODELS = {
        "gpt-5.4-mini": "openai/gpt-5.4-mini",
        "gpt-5.4-nano": "openai/gpt-5.4-nano",
        "free": "openai/gpt-oss-20b:free",
        "free2": "deepseek/deepseek-v4-flash",
        "auto": "openrouter/auto"
    }

    # варианты системного промпта, в request передается ключ
    SYS_PROMPTS = {
        "default": "Верни в формате Markdown",
        "summary": "Сделай краткое содержание текста, без потери смысла."
    }

    def __init__(self, api_key: str = openkey):
        # ключ для доступа к API
        self.api_key = api_key

    def request(
        self,
        prompt: str,
        model: str = "free",
        sys_prompt: str = "default",
        stream: bool = False
    ) -> Generator[str, None, None] | str:
        """Функция делает запрос к ИИ, работает со строками

        Args:
            prompt (str): Ввод пользователя
            model (str, optional): Название модели, котрую
            неоходимо использовать. Defaults to "free".
            sys_prompt (str, optional): Ключ системного промпта
            из SYS_PROMPTS. Defaults to "default".
            stream (bool, optional): True - ответ стримингом (генератор
            чанков), False - сразу весь ответ строкой. Defaults to False.

        Returns:
            Generator[str] | str: генератор чанков при stream=True,
            иначе полный текст ответа ИИ
        """
        print("AIAgent.request start")
        # получаем реальное название модели по псевдониму
        model_pik = self.MODELS.get(model)

        # тело запроса к ИИ, общее для обоих режимов
        payload = {
            "model": model_pik,
            "stream": stream,
            "messages": [
                {
                "role": "system",
                "content": self.SYS_PROMPTS[sys_prompt]
            },
            {
                "role": "user",
                "content": prompt
            }
            ],
            "provider": {
            "ignore": [
                "openai",      # Самые жесткие блокировки
                "anthropic",   # Тоже часто блокируют напрямую
                "google"       # Если запрос идет напрямую (не через посредников)
            ],
            "order": ["together", "fireworks", "deepinfra", "novita"]},
            "route": "fallback",
            "transforms": ["unfiltered"]
        }

        if stream:
            return self._stream_request(payload)
        return self._simple_request(payload)

    def _post(self, payload: dict, stream: bool) -> requests.Response:
        """Отправляет запрос к ИИ через OpenRouter."""
        return requests.post(
            url=self.URL,
            headers={"Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json"},
            stream=stream,
            data=json.dumps(payload)
        )

    def _simple_request(self, payload: dict) -> str:
        """Запрос к ИИ без стриминга.

        Returns:
            str: полный текст ответа ИИ или пустая строка при ошибке
        """
        try:
            response = self._post(payload, stream=False)
            # выдаст ошибку если не удасться подключиться к серверу ИИ или возникнут проблемы с сетью
            response.raise_for_status()
            # текст ответа лежит в choices[0].message.content
            return response.json()["choices"][0]["message"]["content"] or ""
        except Exception as e:
            print(f"Ошибка: {e}")
            print(traceback.print_exc())
            return ""

    def _stream_request(self, payload: dict) -> Generator[str, None, None]:
        """Запрос к ИИ со стримингом.

        Yields:
            str: чанки ответа ИИ (json) в формате SSE
        """
        response = None
        # делаем запрос к ИИ с включенным стримом
        try:
            response = self._post(payload, stream=True)

            # выдаст ошибку если не удасться подключиться к серверу ИИ или возникнут проблемы с сетью
            response.raise_for_status()

            # Построчно читаем ответ ИИ и сразу перенаправляем клиенту
            for line in response.iter_lines():
                if line:
                    # декодируем строку из байтов в текст
                    decoded_line = line.decode('utf-8')
                    # отрпавляем клиенту только строки с данными, игнорируя служебные сообщения
                    if decoded_line.startswith("data: "):
                        # убираем преписку data, чтобы в дальнейшем преобразовать строку в словарь
                        decoded_line = decoded_line[5:].strip()
                        # п
                        if decoded_line == "[DONE]":
                            break
                        # Передаем строку дальше клиенту в формате SSE
                        yield f"{decoded_line}\n\n"

        except GeneratorExit:
            # КРИТИЧЕСКИ ВАЖНО: Этот блок сработает СРАЗУ, как только клиент
            # на сайте нажмет "Отмена" (или закроет вкладку), разорвав сокет с Flask.
            print("[Flask] Клиент отменил запрос. Экстренно закрываем соединение с ИИ...")
        except Exception as e:
            print(f"Ошибка: {e}")
            print(traceback.print_exc())
        finally:
            # Гарантированно закрываем сетевой сокет с ИИ
            if response is not None:
                response.close()

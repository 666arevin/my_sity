import requests
import json
from typing import Generator
import logging
from requests import HTTPError, Timeout, ConnectionError, RequestException
import dotenv
import os
from .exceptions import AIError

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

    # тексты ошибок для пользователя по коду ответа OpenRouter
    MSG = "Ошибка возникла между сервером и API, рекомендуем обратиться в тех поддержку или сменить модель"
    HTTP_ERRORS = {
        400: MSG,
        401: MSG,
        402: MSG,
        403: "Выбранная модель не доступна, рекомендуем попробовать другую",
        408: "Время ожидания истекло, нейросеть отвечала слишком долго, повторите попытку позже или выберите другую модель",
        429: "Слишком много запросов, повторите попытку позже или выберите другую модель",
        502: "Сбой на стороне нейросети",
        503: "Нет доступных серверов для обработки запроса",
    }

    # варианты системного промпта, в request передается ключ
    SYS_PROMPTS = {
        "default": "Верни в формате Markdown",
        "summary": "Сделай краткое содержание текста, без потери смысла."
    }

    def __init__(self, api_key: str = openkey):
        # логгер класса: app.модуль.ИмяКласса, имя метода в лог
        # подставляет %(funcName)s, настройки в data/logging_config.json
        self.logger = logging.getLogger(f"{__name__}.{self.__class__.__qualname__}")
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
        self.logger.debug("Начал работу")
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
            self.logger.exception("Ошибка при запросе к ИИ без стриминга")
            return ""

    def _stream_request(self, payload: dict) -> Generator[str, None, None]:
        """Запрос к ИИ со стримингом. Это обычная функция, а не генератор,
        поэтому подключение к ИИ происходит сразу при вызове, еще до того,
        как Flask отправит клиенту статус 200. Так ошибку подключения
        ловит errorhandler во views.py и отдает клиенту ее код.

        Raises:
            AIError: если не удалось подключиться к ИИ или он ответил ошибкой

        Returns:
            Generator[str]: генератор чанков ответа ИИ (_read_stream)
        """
        response = None
        try:
            # делаем запрос к ИИ с включенным стримом
            response = self._post(payload, stream=True)

            # выдаст ошибку если не удасться подключиться к серверу ИИ или возникнут проблемы с сетью
            response.raise_for_status()
        except HTTPError as e:
            # сервер ИИ ответил ошибкой (401, 403, 429, 500 и т.д.), передаем его код
            self.logger.error("ИИ ответил ошибкой: %s", e)
            response.close()

            # переводим код ошибки ИИ в понятный пользователю текст,
            # для кодов, которых нет в словаре, берем общий текст
            status = e.response.status_code
            msg = self.HTTP_ERRORS.get(status, "Ошибка при запросе к нейросети, повторите попытку позже")
            raise AIError(msg, status_code=status)
        except Timeout as e:
            # Timeout стоит выше ConnectionError, потому что ConnectTimeout наследует оба
            self.logger.error("ИИ не ответил вовремя: %s", e)
            raise AIError("ИИ слишком долго не отвечает", status_code=504)
        except ConnectionError as e:
            # нет сети или сервер ИИ недоступен
            self.logger.error("Не удалось подключиться к ИИ: %s", e)
            raise AIError("Не удалось подключиться к ИИ", status_code=503)
        except RequestException as e:
            # любая другая ошибка requests
            self.logger.error("Ошибка при запросе к ИИ: %s", e)
            raise AIError("Ошибка при запросе к ИИ", status_code=502)
        except Exception as e:
            # ошибка в нашем коде
            self.logger.exception("Ошибка при запросе к ИИ")
            if response is not None:
                response.close()
            raise AIError("Внутренняя ошибка сервера", status_code=500)

        # подключились успешно, дальше только читаем ответ
        return self._read_stream(response)

    def _read_stream(self, response: requests.Response) -> Generator[str, None, None]:
        """Читает ответ ИИ построчно и отдает чанки клиенту.
        Клиент уже получил статус 200, поэтому ошибку здесь можно
        только записать в лог, стрим при этом заканчивается.

        Yields:
            str: чанки ответа ИИ (json), разделенные \n\n
        """
        try:
            # Построчно читаем ответ ИИ и сразу перенаправляем клиенту
            for line in response.iter_lines():
                if line:
                    # декодируем строку из байтов в текст
                    decoded_line = line.decode('utf-8')
                    # отрпавляем клиенту только строки с данными, игнорируя служебные сообщения
                    if decoded_line.startswith("data: "):
                        # убираем преписку data, чтобы в дальнейшем преобразовать строку в словарь
                        decoded_line = decoded_line[5:].strip()
                        # ИИ закончил ответ
                        if decoded_line == "[DONE]":
                            break
                        # Передаем строку дальше клиенту
                        yield f"{decoded_line}\n\n"

        except GeneratorExit:
            # КРИТИЧЕСКИ ВАЖНО: Этот блок сработает СРАЗУ, как только клиент
            # на сайте нажмет "Отмена" (или закроет вкладку), разорвав сокет с Flask.
            self.logger.info("Клиент отменил запрос. Экстренно закрываем соединение с ИИ...")
        except RequestException as e:
            # соединение с ИИ оборвалось посреди ответа
            self.logger.error("Ошибка при чтении ответа ИИ: %s", e)
        except Exception as e:
            # ошибка в нашем коде
            self.logger.exception("Ошибка при стриминге ответа ИИ")

        finally:
            # Гарантированно закрываем сетевой сокет с ИИ
            response.close()

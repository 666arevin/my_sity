import requests
import json
from typing import Generator
import logging
from requests import HTTPError, Timeout, ConnectionError, RequestException
import dotenv
import os
from pathlib import Path
from .exceptions import AIError, UnexpectedError, NonExistentModel

# загружаем ключ из .env
dotenv.load_dotenv()
openkey = os.getenv("OpenAI_API_KEY")

# конфиг ИИ: адрес API, модели, тексты ошибок, системные промпты
CONFIG_PATH = Path(__file__).resolve().parent / "data" / "ai_config.json"


class AIAgent():
    """Класс для запросов к ИИ через OpenRouter.
    Поддерживает ответ стримингом и обычный ответ строкой.
    Все настройки (адрес API, модели, тексты ошибок, системные промпты,
    провайдеры) загружаются из data/ai_config.json.

    Args:
        api_key (str): ключ для доступа к API. Defaults to ключ из .env.
        config_path (Path): путь к конфигу ИИ. Defaults to CONFIG_PATH.
    """

    # таймауты запроса к ИИ в секундах: (подключение, ожидание данных).
    # ожидание считается не на весь ответ, а между кусками данных,
    # поэтому длинный стрим не обрывается, пока ИИ продолжает писать
    TIMEOUT = (10, 60)

    def __init__(self, api_key: str = openkey, config_path: Path = CONFIG_PATH):
        # логгер класса: app.модуль.ИмяКласса, имя метода в лог
        # подставляет %(funcName)s, настройки в data/logging_config.json
        self.logger = logging.getLogger(f"{__name__}.{self.__class__.__qualname__}")
        # ключ для доступа к API
        self.api_key = api_key

        with open(config_path, encoding="utf-8") as file:
            config = json.load(file)

        # адрес API OpenRouter
        self.url = config["url"]
        # псевдонимы моделей и их реальные названия (Имя -> ID)
        self.models: dict = config["models"]
        # тексты ошибок для пользователя по коду ответа OpenRouter,
        # ключи в json всегда строки: "429", а не 429
        self.http_errors: dict = config["http_errors"]
        # текст для кодов, которых нет в http_errors
        self.default_http_error = config["default_http_error"]
        # варианты системного промпта, в request передается ключ
        self.sys_prompts: dict = config["sys_prompts"]
        # настройки выбора провайдера в OpenRouter: ignore - провайдеры,
        # которые часто блокируют запросы, order - порядок перебора
        self.provider: dict = config["provider"]
        self.route = config["route"]
        self.transforms = config["transforms"]

    def request(
        self,
        prompt: str,
        model: str = "Auto Router",
        sys_prompt: str = "default",
        stream: bool = False
    ) -> Generator[str, None, None] | str:
        """Функция делает запрос к ИИ, работает со строками

        Args:
            prompt (str): Ввод пользователя
            model (str, optional): Человекочитаемое название модели (ключ в конфиге).
                                   Defaults to "Auto Router".
            sys_prompt (str, optional): Ключ системного промпта из sys_prompts.
                                        Defaults to "default".
            stream (bool, optional): True - ответ стримингом (генератор чанков),
                                     False - сразу весь ответ строкой. Defaults to False.

        Returns:
            Generator[str] | str: генератор чанков при stream=True,
            иначе полный текст ответа ИИ
        """
        self.logger.debug("Начал работу")

        # Преобразуем имя модели в её реальный ID
        if model in self.models:
            actual_model_id = self.models[model]
        elif model in self.models.values():
            # Поддержка передачи ID напрямую (для обратной совместимости во время миграции)
            actual_model_id = model
        else:
            raise NonExistentModel()

        # Безопасное получение системного промпта
        system_content = self.sys_prompts.get(sys_prompt, self.sys_prompts.get("default"))

        # тело запроса к ИИ, общее для обоих режимов
        payload = {
            "model": actual_model_id,
            "stream": stream,
            "messages": [
                {
                    "role": "system",
                    "content": system_content
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            "provider": self.provider,
            "route": self.route,
            "transforms": self.transforms
        }

        if stream:
            return self._stream_request(payload)
        return self._simple_request(payload)

    def _post(self, payload: dict, stream: bool) -> requests.Response:
        """Отправляет запрос к ИИ через OpenRouter.

        Raises:
            Timeout: если ИИ не подключился или замолчал дольше TIMEOUT.
        """
        return requests.post(
            url=self.url,
            headers={"Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json"},
            stream=stream,
            data=json.dumps(payload),
            # без таймаута requests ждет ответа бесконечно
            timeout=self.TIMEOUT
        )

    def _simple_request(self, payload: dict) -> str:
        """Запрос к ИИ без стриминга.

        Raises:
            AIError: если не удалось подключиться к ИИ или он ответил ошибкой.
            UnexpectedError: если ответ ИИ в неожиданном формате
                или ошибка в нашем коде.

        Returns:
            str: полный текст ответа ИИ (пустая строка, если ИИ вернул пустой текст)
        """
        try:
            response = self._post(payload, stream=False)
            # выдаст ошибку если не удасться подключиться к серверу ИИ или возникнут проблемы с сетью
            response.raise_for_status()
            # текст ответа лежит в choices[0].message.content
            return response.json()["choices"][0]["message"]["content"] or ""
        except RequestException:
            self.logger.exception("Ошибка при запросе к ИИ без стриминга")
            raise AIError("Ошибка при запросе к ИИ", status_code=502)
        except Exception as e:
            # ошибка в нашем коде или ИИ ответил в неожиданном формате
            # (нет choices, не json и т.п.)
            self.logger.exception("Произошла непредвиденная ошибка при запросе к ИИ без стриминга")
            raise UnexpectedError() from e
            

    def _stream_request(self, payload: dict) -> Generator[str, None, None]:
        """Запрос к ИИ со стримингом. Это обычная функция, а не генератор,
        поэтому подключение к ИИ происходит сразу при вызове, еще до того,
        как Flask отправит клиенту статус 200. Так ошибку подключения
        ловит маршрут во views.py (user_input) и отдает клиенту ее код.

        Коды ошибок для клиента (status_code у AIError) даются с точки
        зрения нашего сервера, а не OpenRouter:
            502 - ИИ ответил ошибкой или другая ошибка запроса;
            503 - не удалось подключиться к ИИ;
            504 - ИИ не ответил вовремя (Timeout или 408 от OpenRouter);
            429 - превышен лимит запросов к ИИ;
            500 - ошибка в нашем коде.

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
            # сервер ИИ ответил ошибкой (401, 403, 429, 500 и т.д.),
            # его исходный код остается в логе
            self.logger.error("ИИ ответил ошибкой: %s", e)
            response.close()

            # переводим код ошибки ИИ в понятный пользователю текст,
            status = e.response.status_code
            msg = self.http_errors.get(str(status), self.default_http_error)

            # код OpenRouter клиенту не передаем: например 401 от OpenRouter
            # значит неверный ключ нашего сервера, а не что клиент не авторизован.
            # для клиента это ошибка внешнего сервиса (ИИ) - 502, кроме лимита
            # запросов и таймаута, их клиенту нужно знать
            if status == 429:
                client_status = 429
            elif status == 408:
                client_status = 504
            else:
                client_status = 502

            raise AIError(msg, status_code=client_status)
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

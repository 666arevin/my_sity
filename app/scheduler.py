import requests
from requests import Session, Response, RequestException
from requests.exceptions import RetryError
from typing import Any, Dict, List, Optional, Union
from pathlib import Path
import threading
from urllib3.util.retry import Retry
from requests.adapters import HTTPAdapter
from time import sleep
import logging
import json

BASE_DIR = Path(__file__).resolve().parent
SAVE_DIR = BASE_DIR / "data"
# Создаем папку заранее при импорте модуля
SAVE_DIR.mkdir(parents=True, exist_ok=True)


class CatalogProvider:
    """Класс для управления каталогом ИИ моделей через API OpenRouter."""

    def __init__(self) -> None:
        """Инициализирует провайдер каталога, настраивает логгер и стратегию повторных попыток."""
        self.logger = logging.getLogger(f"{__name__}.{self.__class__.__qualname__}")
        self.was_critical_error = False

        # Настройка стратегии автоматических повторов запроса при сетевых ошибках или лимитах
        retry_strategy = Retry(
            total=4,
            backoff_factor=3,
            status_forcelist=[429, 500, 502, 503, 504],
            raise_on_status=True,
            allowed_methods=["GET"],
        )
        self.adapter = HTTPAdapter(max_retries=retry_strategy)

        # достаем из файла домен аггрегатора, чтобы сделать ссылки на страницы
        file_path = SAVE_DIR / "ai_config.json"

        # если нужных данных нет, то домен будет error
        if file_path.exists():
            with open(file_path, mode="r", encoding="utf-8") as f:
                data: dict = json.load(f)
                self.aggregator_domen = data.get("aggregator_domain", "error")
        else:
            self.aggregator_domen = "error"


    def _load_models_list(self) -> List[str]:
        """Загружает список ID разрешенных моделей из локального конфига.

        Returns:
            List[str]: Список идентификаторов моделей. Возвращает пустой список, если файл отсутствует.
        """
        file_path = SAVE_DIR / "ai_config.json"
        if not file_path.exists():
            return []

        with open(file_path, mode="r", encoding="utf-8") as f:
            data: dict = json.load(f)
            return data.get("models", {}).values()



    def _request_get(self, session: Session) -> Response:
        """Выполняет GET запрос к API OpenRouter.

        Args:
            session (Session): Активная сессия requests.

        Returns:
            Response: Объект ответа сервера.
        """
        response = session.get(
            url="https://openrouter.ai/api/v1/models",
            timeout=30,
        )
        response.raise_for_status()
        return response

    @staticmethod
    def _get(data: Dict[str, Any], *keys: str, default: Any = None) -> Any:
        """Безопасно извлекает значение из глубоко вложенного словаря по цепочке ключей.

        Args:
            data (Dict[str, Any]): Словарь для поиска.
            *keys (str): Последовательность ключей.
            default (Any): Значение по умолчанию.

        Returns:
            Any: Найденное значение или default.
        """
        current = data
        for key in keys:
            if isinstance(current, dict):
                current = current.get(key)
            else:
                return default
        return current if current is not None else default

    @staticmethod
    def _per_million(value: Any) -> Optional[float]:
        """Конвертирует цену за токен в стоимость за 1 миллион токенов.

        Args:
            value (Any): Цена одного токена.

        Returns:
            Optional[float]: Стоимость за 1 млн токенов или None.
        """
        try:
            return float(value) * 1_000_000
        except (ValueError, TypeError):
            return None

    def _data_processing(self, models_data: Dict[str, Any]) -> Dict[str, Any]:
        """Преобразует сырые данные модели в упрощенный формат приложения.

        Args:
            models_data (Dict[str, Any]): Сырой словарь данных одной модели.

        Returns:
            Dict[str, Any]: Обработанный словарь.
        """
        processed_data = {
            "id": models_data.get("id"),
            "model_name": models_data.get("name", "None"),
            "intelligence_index": self._get(
                models_data, "benchmarks", "artificial_analysis", "intelligence_index"
            ),
            "coding_index": self._get(
                models_data, "benchmarks", "artificial_analysis", "coding_index"
            ),
            "finance_and_accounting_index": self._get(
                models_data, "benchmarks", "artificial_analysis", "finance_and_accounting_index"
            ),
            "healthcare_and_medical_index": self._get(
                models_data, "benchmarks", "artificial_analysis", "healthcare_and_medical_index"
            ),
            "economics_index": self._get(
                models_data, "benchmarks", "artificial_analysis", "economics_index"
            ),
            "context_length": models_data.get("context_length"),
            "input_modalities": self._get(
                models_data, "architecture", "input_modalities",
            ),
            "output_modalities": self._get(
                models_data, "architecture", "output_modalities",
            ),
            "price_prompt_per_1m": self._per_million(
                self._get(models_data, "pricing", "prompt")
            ),
            "price_completion_per_1m": self._per_million(
                self._get(models_data, "pricing", "completion")
            ),
            "supported_efforts": self._get(
                models_data, "reasoning", "supported_efforts"
            ),
            "default_effort": self._get(
                models_data, "reasoning", "default_effort"
            ),
            "detailed_info_link": f"{self.aggregator_domen}{models_data.get("id")}"
        }

        return processed_data
        
    def _save_processed_data(self, processed_data: Dict[str, Any]) -> None:
        """Сохраняет обработанные данные в локальный JSON файл.

        Args:
            processed_data (Dict[str, Any]): Словарь с данными об ИИ моделях, 
                подготовленный для записи.
        """
        file_path = SAVE_DIR / "models_catalog.json"
        with open(file_path, mode="w", encoding="utf-8") as f:
            json.dump(processed_data, f, indent=4)

    def _update_models_loop(self) -> None:
        """Внутренний бесконечный цикл для фоновой синхронизации данных.

        Метод выполняет обновление каталога через `update_models_data`, после чего
        засыпает на 5 часов (18 000 секунд). Предназначен для работы внутри 
        отдельного потока.
        """
        while True:
            # работа и сохранения данных
            self.update_models_data()
            self.logger.debug("Каталог моделей обновлен на сервере.")
            # задержка перед следующем обновлением данных
            sleep(18_000)

    def update_models_data(self) -> int:
        """Основной метод синхронизации каталога. Скачивает новые данные и сохраняет их.

        Returns:
            int: Код статуса операции (0 при ошибке, иначе успех).
        """
        wrapped_data: Dict[str, List] = {"data": list()}
        with requests.Session() as session:
            session.mount("https://", self.adapter)

            try:
                response = self._request_get(session)
                raw_payload = response.json().get("data", [])
            except RetryError as e:
                self.logger.critical("Ошибка OpenRouter (RetryError): %s", e)
                self.was_critical_error = True
                return 0
            except (RequestException, TypeError, KeyError) as e:
                self.logger.critical("Критическая ошибка запроса/парсинга: %s", e)
                self.was_critical_error = True
                return 0

            allowed_models = self._load_models_list()
            for model in raw_payload:
                if model.get("id") in allowed_models:
                    processed = self._data_processing(model)
                    wrapped_data["data"].append(processed)

            self._save_processed_data(wrapped_data)

        self.logger.info("Синхронизация каталога успешно завершена.")
        return 1

    def run_update_loop(self) -> None:
        """Запускает выполнение фонового цикла обновления в отдельном демоне.

        Создает новый поток, который работает в режиме `daemon=True`, что позволяет
        приложению завершаться без необходимости принудительной остановки этого потока.
        """
        thread = threading.Thread(target=self._update_models_loop, daemon=True)
        thread.start()
        self.logger.info("Фоновый поток обновления запущен.")


    

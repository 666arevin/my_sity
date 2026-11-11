import json
import logging.config
from pathlib import Path

# корень проекта (папка над app)
BASE_DIR = Path(__file__).resolve().parent.parent
# конфиг логгера
CONFIG_PATH = BASE_DIR / "app" / "data" / "logging_config.json"
# папка, куда сохраняются файлы логов
LOGS_DIR = BASE_DIR / "logs"


def setup_logging() -> None:
    """Загружает конфиг логгера из json и применяет его.
    Вызывается один раз при запуске приложения."""
    with open(CONFIG_PATH, encoding="utf-8") as file:
        config = json.load(file)

    # RotatingFileHandler сам папку не создает, без нее будет ошибка
    LOGS_DIR.mkdir(exist_ok=True)

    # путь к файлу в конфиге относительный, делаем его от корня проекта,
    # чтобы логи не зависели от того, из какой папки запущен сервер
    file_handler = config["handlers"]["file"]
    file_handler["filename"] = str(BASE_DIR / file_handler["filename"])

    logging.config.dictConfig(config)

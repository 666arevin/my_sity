import functools
from typing import Callable, ParamSpec, TypeVar
from sqlalchemy.exc import SQLAlchemyError
import logging

# логгер этого модуля, настройки берутся из data/logging_config.json
logger = logging.getLogger(__name__)

# P - параметры декорируемого метода, R - то, что он возвращает.
# нужны, чтобы редактор видел у обертки ту же сигнатуру, что у метода,
# а не (...) -> Any
P = ParamSpec("P")
R = TypeVar("R")


def log_db_errors(func: Callable[P, R]) -> Callable[P, R]:
    """Декоратор для методов репозиториев (ChatRepository и т.п.). Если при работе с БД
    произошла ошибка, пишет ее в лог (с traceback) и выбрасывает дальше,
    ее ловит errorhandler(SQLAlchemyError) во views.py.
    Если ошибки не было, пишет в лог, что метод отработал штатно.

    Args:
        func (Callable): метод репозитория

    Returns:
        Callable: тот же метод, но с логированием ошибок
    """
    # wraps сохраняет у обертки имя и документацию самого метода
    @functools.wraps(func)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        try:
            res = func(*args, **kwargs)
        except SQLAlchemyError:
            logger.exception("%s ошибка", func.__qualname__)
            # выбрасываем ту же ошибку дальше
            raise

        logger.debug("%s отработал штатно.", func.__qualname__)
        return res

    return wrapper
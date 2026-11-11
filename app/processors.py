from .ai_agent import AIAgent
from datetime import datetime
from .DataBase.core import DataBaseManager
from .DataBase.models import Messages, Chat
from sqlalchemy import asc
import logging

# логгер этого модуля, настройки берутся из data/logging_config.json
logger = logging.getLogger(__name__)

"""Данный файл является прослойкой, которой берет на себя обработку данных,
полученнх от клиента. А также вызывает менеджер DataBaseManager, который
вставит все данные в базу данных и закомитит их."""

db_manager = DataBaseManager()
ai_agent = AIAgent()

def save_message(message: dict, make_summary: True | False = False) -> None:
    """Функция вставляет сообщение (все данные о нем) в БД.
    Данные из формы клиента приходят строками, поэтому chat_id
    и message_time приводятся к типам модели Messages.

    Args:
        message (dict): данные о сообщение (request.form.to_dict())
        make_summary (True | False): _description_. Defaults to False.

    Raises:
        ValueError: если chat_id не число,
            либо message_time не в формате ЧЧ:ММ:СС.
    """
    logger.debug("Сохраняю сообщение %s", message)
    # если id чата нет, значит у пользователя нет сессии,
    # такое сообщение не сохраняем
    if not message.get("chat_id"):
        return

    # id чата: "11" -> 11
    message["chat_id"] = int(message["chat_id"])

    # время сообщения: "14:05:09" -> time(14, 5, 9)
    message["message_time"] = datetime.strptime(
        message.get("message_time", ""), "%H:%M:%S"
    ).time()

    # проверяем нужно ли делать краткое содержание
    if make_summary:

        # делаем краткое содержание через ИИ
        # запрос без стриминга, сразу получаем весь текст
        retelling = ai_agent.request(
            message["content"],
            model="free",
            sys_prompt="summary",
            stream=False
        )

        # записываем краткое содержания от ИИ
        message["retelling"] = retelling


    # вставляем в orm модель Messages собранный словарик
    db_manager.insert_data(Messages, [message])


def save_ai_message(
    content: str,
    user_message: dict,
    make_summary: True | False = False
) -> None:
    """Сохраняет в БД ответ ИИ на сообщение пользователя.

    Args:
        content (str): полный текст ответа ИИ (собранный из стрима)
        user_message (dict): данные сообщения пользователя, из них
            берутся chat_id и ai_v
        make_summary (True | False): делать ли краткое содержание
            ответа через ИИ. Defaults to False.
    """
    # если ИИ ничего не ответил, сохраняем сообщение об ошибке,
    # чтобы потом показать пользователю, что попытка запроса была
    if not content:
        content = "Не удалось подключиться к ИИ"
        # для текста ошибки краткое содержание не нужно
        make_summary = False

    ai_message = {
        "chat_id": user_message.get("chat_id"),
        "role": "assistant",
        "ai_v": user_message.get("ai_v"),
        "content": content,
        "message_time": datetime.now().strftime("%H:%M:%S"),
    }
    save_message(ai_message, make_summary=make_summary)


def create_new_chat_db() -> int | None:
    """Создает в БД новый чат. Чат создается при первом запросе
    пользователя, поэтому req_count сразу равен 1.
    id выдает сама БД (автоинкремент), поэтому он всегда уникальный.

    Returns:
        int | None: id созданного чата, None если чат создать не удалось.
    """
    new_chat = {
        # пока заглушка, название чата
        "annotation": "Новый чат",
        # чат создается при первом запросе
        "req_count": 1,
    }
    ids = db_manager.insert_data(Chat, [new_chat])

    return ids[0] if ids else None


def get_chats_from_db():
    # надо будет добавить обротку сессии пользователя
    """Получает данные о чатах пользователя из БД
    и обрабатывает их выдавая список словарей.

    Returns:
        _type_: list[dict]: Список словарей с данными о чатах.
    """
    data = db_manager.get_data(Chat)
    chats_json = list()
    for i in data:
        chats_json.append({
            "id": i.id,
            "annotation": i.annotation,
            "req_count": f"Количество запросов: {i.req_count}",
            "created_at": i.created_at.isoformat() if i.created_at else None
        })
    return chats_json

def get_chat_data(chat_id: int) -> list[dict]:
    """Данная функция достает из БД сообщения для нужного чата.

    Args:
        chat_id (int): id чата котоырй нужно получить.

    Returns:
        dict: 
    """
    # получаем данные из БД по указанному фильтру
    chat_data = db_manager.get_data(
        table=Messages,
        sort={"created_at": asc},
        chat_id=chat_id
    )
    
    # формируем из полученных данных список словарей
    data_json = [
        {
            "role": i.role,
            "ai_v": i.ai_v,
            "content": i.content,
            "retelling": i.retelling,
            "message_time": str(i.message_time)[:-3]
        }
        for i in chat_data
    ]
    return data_json


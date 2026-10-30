from .ai_agent import AI_request
from datetime import datetime
from .DataBase.core import DataBaseManager
from .DataBase.models import Messages, Chat
from sqlalchemy import asc

"""Данный файл является прослойкой, которой берет на себя обработку данных,
полученнх от клиента. А также вызывает менеджер DataBaseManager, который
вставит все данные в базу данных и закомитит их."""

db_manager = DataBaseManager()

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
        prompt = "Сделай краткое содержание текста, без потери смысла."
        retelling = AI_request(
            message["content"],
            model="free",
            sys_prompt=prompt
        )

        # записываем краткое содержания от ИИ
        message["retelling"] = retelling


    # вставляем в orm модель Messages собранный словарик
    db_manager.insert_data(Messages, [message])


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


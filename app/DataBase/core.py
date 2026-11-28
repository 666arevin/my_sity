from .models import Base, Chat, Message
from .connect import engine
from sqlalchemy import orm, select, func, update, delete
from datetime import time
from sqlalchemy import Row
from app.decorators import log_db_errors


"""В данном файле запросы к БД под конкретные задачи. Здесь только
составление запросов и работа с сессией, никакой обработки данных:
подготовкой данных и сборкой ответа клиенту занимается ChatService
в processors.py."""


class ChatRepository:
    """Запросы к БД, связанные с чатами и сообщениями."""

    def __init__(self):
        # шаблон сессии (не само подключение) для работы с данными в таблицах
        self.session_factory = orm.sessionmaker(engine)

    def create_tables(self) -> None:
        """Создает в БД все таблицы из models.py, которых еще нет.
        Существующие таблицы и данные в них не трогает.
        """
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)

    @log_db_errors
    def add_chat(self, annotation: str) -> int:
        """Создает в БД новый чат.

        Args:
            annotation (str): название чата.

        Raises:
            SQLAlchemyError: если не удалось сохранить чат в БД.

        Returns:
            int: id созданного чата (выдает БД).
        """
        chat = Chat(annotation=annotation, is_annotated=False)

        # begin() сам делает commit при выходе из with
        with self.session_factory.begin() as ses:
            ses.add(chat)
            # flush отправляет INSERT, после него у чата появляется id
            ses.flush()
            # id берем пока сессия открыта, после commit объект недоступен
            chat_id = chat.id

        return chat_id

    @log_db_errors
    def add_message(
        self,
        chat_id: int,
        role: str,
        content: str,
        ai_v: str,
        message_time: time,
        retelling: str | None = None
    ) -> int:
        """Сохраняет в БД сообщение чата.

        Args:
            chat_id (int): id чата, к которому относится сообщение.
            role (str): кто написал: "user" или "assistant".
            content (str): текст сообщения.
            ai_v (str): версия ИИ, выбранная в чате.
            message_time (time): время сообщения.
            retelling (str | None): краткое содержание. Defaults to None.

        Raises:
            SQLAlchemyError: если не удалось сохранить сообщение в БД.

        Returns:
            int: id сохраненного сообщения.
        """
        message = Message(
            chat_id=chat_id,
            role=role,
            content=content,
            ai_v=ai_v,
            message_time=message_time,
            retelling=retelling
        )

        with self.session_factory.begin() as ses:
            ses.add(message)
            ses.flush()
            message_id = message.id

        return message_id

    @log_db_errors
    def get_chats(self) -> list[Row[tuple[Chat, int]]]:
        """Получает из БД все чаты, от старых к новым, и для каждого
        считает количество запросов (сообщений пользователя).

        Raises:
            SQLAlchemyError: если не удалось получить чаты из БД.

        Returns:
            list[Row[tuple[Chat, int]]]: пары (чат, количество запросов).
                Чаты без сообщений тоже попадают, с количеством 0.
        """
        stmt = (
            select(Chat, func.count(Message.id))
            .outerjoin(
                Message,
                (Message.chat_id == Chat.id) & (Message.role == "user")
            )
            .group_by(Chat.id)
            .order_by(Chat.created_at)
        )

        with self.session_factory() as ses:
            chats = ses.execute(stmt).all()

        return chats

    @log_db_errors
    def get_messages(self, chat_id: int) -> list[Message]:
        """Получает из БД сообщения чата, от старых к новым.

        Args:
            chat_id (int): id чата.

        Raises:
            SQLAlchemyError: если не удалось получить сообщения из БД.

        Returns:
            list[Message]: сообщения чата, пустой список если их нет.
        """
        stmt = (
            select(Message)
            .where(Message.chat_id == chat_id)
            .order_by(Message.created_at)
        )

        with self.session_factory() as ses:
            messages = ses.scalars(stmt).all()

        return messages

    @log_db_errors
    def update_annotation(self, chat_id: int, annotation: str, is_annotated: bool) -> int | None:
        """Обновляет название (annotation) чата.

        Args:
            chat_id (int): id чата, название которого нужно обновить.
            annotation (str): новое название чата.
            is_annotated (bool): True - название сделал ИИ, False - временное,
                его нужно будет переделать.

        Raises:
            SQLAlchemyError: если не удалось обновить чат в БД.

        Returns:
            int | None: id обновленного чата. None, если чата с таким id
                нет: это не ошибка БД, просто ни одна строка не обновилась.
        """
        # создаем правило
        stmt = (
            update(Chat)
            .where(Chat.id == chat_id)
            .values(annotation=annotation, is_annotated=is_annotated)
            .returning(Chat.id)
        )

        # делаем запрос к БД
        with self.session_factory.begin() as ses:
            updated_id = ses.scalars(stmt).first()

        return updated_id

    @log_db_errors
    def delete_chat(self, chat_id: int) -> bool:
        """Удаляет чат из БД. Благодаря cascade в модели, связанные сообщения удалятся автоматически.

        Args:
            chat_id (int): id чата для удаления.

        Returns:
            bool: True, если чат был удален, False, если чат не найден.

        Raises:
            SQLAlchemyError: если не удалось удалить чат.
        """
        stmt = (
            delete(Chat)
            .where(Chat.id == chat_id)
        )

        with self.session_factory.begin() as ses:
            result = ses.execute(stmt)
            return result.rowcount > 0

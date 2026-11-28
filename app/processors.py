from .ai_agent import AIAgent
from datetime import datetime, time
from .DataBase.core import ChatRepository
import logging
from .exceptions import AIError

"""Данный файл является прослойкой между views.py и БД. Здесь методы
под конкретные задачи (сохранить сообщение, создать чат и т.п.):
они готовят данные из запроса клиента, вызывают запросы
ChatRepository из core.py и собирают ответ для клиента.
Ошибки БД (SQLAlchemyError) здесь не ловятся, их обрабатывает
errorhandler во views.py."""


class ChatService:
    """Обработка данных чатов и сообщений перед записью в БД
    и после чтения из нее.

    Args:
        repository (ChatRepository): запросы к БД для чатов и сообщений.
        ai_agent (AIAgent): объект для запросов к ИИ (краткое содержание).
    """

    def __init__(self, repository: ChatRepository, ai_agent: AIAgent):
        # логгер класса: app.модуль.ИмяКласса, имя метода в лог
        # подставляет %(funcName)s, настройки в data/logging_config.json
        self.logger = logging.getLogger(f"{__name__}.{self.__class__.__qualname__}")
        self.repository = repository
        self.ai_agent = ai_agent

    def save_message(
        self,
        chat_id: int | None,
        role: str,
        content: str,
        ai_v: str,
        message_time: time,
        make_summary: bool = False
    ) -> None:
        """Сохраняет сообщение в БД. Данные уже проверены и приведены
        к нужным типам во views.py.

        Args:
            chat_id (int | None): id чата. None - чат не открыт,
                сообщение не сохраняется.
            role (str): кто написал: "user" или "assistant".
            content (str): текст сообщения.
            ai_v (str): версия ИИ, выбранная в чате.
            message_time (time): время сообщения.
            make_summary (bool): делать ли краткое содержание сообщения
                через ИИ. Defaults to False.

        Raises:
            SQLAlchemyError: если не удалось сохранить сообщение в БД.
        """
        # если id чата нет, значит у пользователя нет сессии,
        # такое сообщение не сохраняем
        if chat_id is None:
            self.logger.info("Сообщение без chat_id не сохранено")
            return

        # делаем краткое содержание через ИИ, если нужно
        retelling = None
        if make_summary:
            retelling = self.ai_agent.request(
                content,
                model="nvidia_nemotron",
                sys_prompt="summary",
                stream=False
            )

        # сохраняем все данные о сообщении в БД
        self.repository.add_message(
            chat_id=chat_id,
            role=role,
            content=content,
            ai_v=ai_v,
            message_time=message_time,
            retelling=retelling
        )

        self.logger.debug("Отработал штатно.")

    def save_ai_message(
        self,
        content: str,
        chat_id: int | None,
        ai_v: str,
        make_summary: bool = False
    ) -> None:
        """Сохраняет в БД ответ ИИ на сообщение пользователя.
        Время ответа - текущее время сервера.

        Args:
            content (str): полный текст ответа ИИ (собранный из стрима)
                или текст ошибки.
            chat_id (int | None): id чата, None - чат не открыт.
            ai_v (str): версия ИИ, выбранная в чате.
            make_summary (bool): делать ли краткое содержание
                ответа через ИИ. Defaults to False.

        Raises:
            SQLAlchemyError: если не удалось сохранить сообщение в БД.
        """
        # если ИИ ничего не ответил, сохраняем сообщение об ошибке,
        # чтобы потом показать пользователю, что попытка запроса была
        if not content:
            content = "Не удалось подключиться к ИИ"
            # для текста ошибки краткое содержание не нужно
            make_summary = False

        self.save_message(
            chat_id=chat_id,
            role="assistant",
            content=content,
            ai_v=ai_v,
            # время без микросекунд, как у сообщений пользователя
            message_time=datetime.now().time().replace(microsecond=0),
            make_summary=make_summary
        )

        self.logger.debug("Отработал штатно.")

    def create_chat(self, content: str) -> int:
        """Создает в БД новый чат с временным названием (начало первого
        сообщения), ИИ здесь не вызывается, чтобы клиент не ждал.
        Настоящее название делает create_annotation отдельным запросом.
        Количество запросов в чате не хранится, оно считается
        при загрузке чатов (get_chats).
        id выдает сама БД (автоинкремент), поэтому он всегда уникальный.

        Args:
            content (str): первое сообщение пользователя в чате.

        Raises:
            SQLAlchemyError: если не удалось сохранить чат в БД.

        Returns:
            int: id созданного чата.
        """
        # создаем чат с временным названием
        chat_id = self.repository.add_chat(content[:30])

        self.logger.debug("Отработал штатно.")

        return chat_id

    def create_annotation(self, chat_id: int, content: str) -> tuple[int | None, str]:
        """Делает через ИИ название (аннотацию) чата по первому сообщению
        и сохраняет его в БД вместо временного.

        Args:
            chat_id (int): id чата, название которого нужно обновить.
            content (str): первое сообщение пользователя в чате.

        Raises:
            SQLAlchemyError: если не удалось обновить чат в БД.
            UnexpectedError: если ИИ ответил в неожиданном формате
                или ошибка в нашем коде.

        Returns:
            tuple[int | None, str]: id обновленного чата (None, если чата
                с таким id нет) и новое название.
        """
        # делаем запрос к ИИ
        try:
            annotation = self.ai_agent.request(
                content,
                sys_prompt="annotation"
            ).strip()

            # флаг, что ИИ сделал название
            is_annotated = True

        except AIError:
            # ИИ недоступен: название - начало сообщения пользователя
            annotation = content[:30]
            is_annotated = False

        # сохраняем новое название
        updated_id = self.repository.update_annotation(
            chat_id,
            annotation,
            is_annotated
        )

        self.logger.debug("Отработал штатно.")

        return updated_id, annotation

    def get_chats(self) -> list[dict]:
        """Получает из БД все чаты и собирает из них список
        словарей для отправки клиенту.

        Returns:
            list[dict]: данные чатов: id, annotation, req_count (количество
                сообщений пользователя, уже строкой для вывода)
                и created_at в формате ISO.
        """
        # надо будет добавить фильтр по сессии пользователя
        chats = self.repository.get_chats()

        # собираем словари для клиента
        chats_json = list()
        for chat, req_count in chats:
            chats_json.append({
                "id": chat.id,
                "annotation": chat.annotation,
                "req_count": f"Количество запросов: {req_count}",
                "created_at": chat.created_at.isoformat() if chat.created_at else None
            })

        self.logger.debug("Отработал штатно.")

        return chats_json

    def get_chat_messages(self, chat_id: int) -> list[dict]:
        """Достает из БД сообщения нужного чата, от старых к новым.

        Args:
            chat_id (int): id чата, сообщения которого нужно получить.

        Returns:
            list[dict]: сообщения чата: role, ai_v, content, retelling
                и message_time в формате ЧЧ:ММ (None, если времени нет).
        """
        messages = self.repository.get_messages(chat_id)

        # собираем словари для клиента
        messages_array = list()
        for mes in messages:
            # время сообщения: time(14, 5, 9) -> "14:05"
            message_time = None
            if mes.message_time:
                message_time = mes.message_time.strftime("%H:%M")

            # добавляем нужный словарь в список
            messages_array.append({
                "role": mes.role,
                "ai_v": mes.ai_v,
                "content": mes.content,
                "retelling": mes.retelling,
                "message_time": message_time
            })

        self.logger.debug("Отработал штатно.")

        return messages_array

    def delete_chat(self, chat_id: int) -> bool:
            """Удаляет чат из БД. Благодаря cascade в модели, связанные сообщения удалятся автоматически.
    
            Args:
                chat_id (int): id чата для удаления.
    
            Returns:
                bool: True, если чат был удален, False, если чат не найден.
    
            Raises:
                SQLAlchemyError: если не удалось удалить чат.
            """
            # отправляем запрос в БД на удаление чатов
            result = self.repository.delete_chat(chat_id)
            
            self.logger.debug(f"Удаление чата {chat_id}: {'успешно' if result else 'не найдено'}")
            return result

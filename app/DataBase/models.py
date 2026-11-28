from sqlalchemy import ForeignKey, Time, Enum, orm, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship
from datetime import datetime, time, timezone
import enum

class RoleEnum(str, enum.Enum):
    USER = "user"
    ASSISTANT = "assistant"

class Base(orm.DeclarativeBase):
    pass

class Message(Base):
    """Таблица, в которой будут храниться сообщения
    и сервисная информация о них.

    Args:
        Base (_type_): Сервисный класс.
    """
    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    chat_id: Mapped[int] = mapped_column(
        ForeignKey("chat.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[RoleEnum] = mapped_column(
        Enum(RoleEnum, values_callable=lambda x: [e.value for e in x]),
        nullable=False
    )
    ai_v: Mapped[str | None] = mapped_column(nullable=True)
    content: Mapped[str | None]
    retelling: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    message_time: Mapped[time] = mapped_column(Time, nullable=True)

    # relationship
    chat: Mapped["Chat"] = relationship(back_populates="messages")

    def __repr__(self) -> str:
        return f"<Message(id={self.id}, chat_id={self.chat_id}, role={self.role})>"


class Chat(Base):
    """Таблица для хранения информации о чатах.

    Args:
        Base (_type_): Сервисный класс.
    """
    __tablename__ = "chat"

    id: Mapped[int] = mapped_column(primary_key=True)
    annotation: Mapped[str] = mapped_column(nullable=False)
    req_count: Mapped[int] = mapped_column(default=0)
    is_annotated: Mapped[bool] = mapped_column(default=False)
    for_deletion: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

    messages: Mapped[list["Message"]] = relationship(
        back_populates="chat",
        cascade="all, delete-orphan",
        passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<Chat(id={self.id}, annotation={self.annotation})>"


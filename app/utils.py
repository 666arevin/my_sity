from .DataBase.models import Base
import re
import json
import markdown
from typing import Callable, Generator
import logging

# логгер этого модуля, настройки берутся из data/logging_config.json
logger = logging.getLogger(__name__)


def get_chunk_content(chunk: str) -> str:
    """Достает текст ответа ИИ из одного чанка стрима.
    Чанк - это json от OpenRouter, текст лежит в choices[0].delta.content.

    Args:
        chunk (str): один чанк из AIAgent.request

    Returns:
        str: текст чанка или пустая строка, если текста в нем нет
    """
    try:
        choices = json.loads(chunk).get("choices") or [{}]
        return choices[0].get("delta", {}).get("content") or ""
    except (json.JSONDecodeError, AttributeError):
        return ""


def stream_and_collect(
    stream: Generator[str, None, None],
    on_finish: Callable[[str], None]
) -> Generator[str, None, None]:
    """Пропускает чанки стрима к клиенту без изменений и параллельно
    собирает текст ответа. Когда стрим закончился (или клиент его
    отменил), один раз вызывает on_finish с собранным текстом.

    Args:
        stream (Generator): генератор чанков из AIAgent.request
        on_finish (Callable): функция, которая получит полный текст ответа

    Yields:
        str: чанки стрима в исходном виде
    """
    parts = []
    try:
        for chunk in stream:
            parts.append(get_chunk_content(chunk))
            yield chunk
    finally:
        # закрываем стрим к ИИ (важно при отмене запроса клиентом)
        stream.close()
        try:
            on_finish("".join(parts))
        except Exception as error:
            logger.exception("Ошибка при сохранении ответа ИИ")

def clean_markdown_response(text):
    return text.strip()


def pars_markopwn(f_path: str):
    """Открывает файл, парсит в html и оборачивает теги 
    table в div.

    Args:
        f_path (str): путь до файла
    """
    with open(f_path, "r", encoding="utf-8") as f:
        text = f.read()

    wrap_res = wrap_tables(text)

    with open("app/htmltest.txt", "w", encoding="utf-8") as f2:
        f2.write(wrap_res)
    
    

def wrap_tables(markdown_str: str) -> str:
    """Парсит markdown и оборачивает теги table в div.

    Args:
        html (str): html строка
    """
    html = markdown.markdown(markdown_str, extensions=["tables", "fenced_code", "nl2br", 'sane_lists', ])
    html = re.sub(r"<table>", "<div class='table-wrap'><table>", html)
    html = re.sub(r"<\/table>", "</table></div>", html)

    html = re.sub(r"<\/h3>", "</h3><hr>", html)
    return html


from bs4 import BeautifulSoup
from pygments import highlight
from pygments.lexers import get_lexer_by_name, TextLexer
from pygments.formatters import HtmlFormatter

def code_parser(text: str) -> str:
    """Функция генерирует классы для подсветки кода.

    Args:
        text (str): входной html

    Returns:
        BeautifulSoup: возвращает готовый html
    """
    soup = BeautifulSoup(text, 'html.parser')
    formatter = HtmlFormatter(cssclass='highlight')

    for code in soup.select('pre > code[class]'):
        lang = next(
            (c.replace('language-', '') for c in code['class'] if c.startswith('language-')),
            None
        )

        source = code.get_text().strip()
        
        try:
            lexer = get_lexer_by_name(lang) if lang else TextLexer()
        except Exception:
            lexer = TextLexer()  # если язык неизвестен — без подсветки
        
        highlighted = highlight(source, lexer, formatter)

        new_tag = BeautifulSoup(highlighted, 'html.parser')

        code.parent.replace_with(new_tag)

        # Получаем CSS для вставки в <style>
    return str(soup)


def update_fields(old_data: Base, new_data: dict) -> bool:
    """Функция меняет значения столбцов у строки таблицы ORM.
    Изменения пока только в объекте python, в БД они попадут
    после commit сессии, в которой была получена строка.

    Пример:
        update_fields(chat, {"annotation": "Новое название"})
        у чата столбец annotation станет "Новое название".

    Args:
        old_data (Base): Строка таблицы ORM, которую надо изменить.
        new_data (dict): Словарь, где ключ это название столбца,
        а значение это новое значение столбца. Если столбца
        с таким названием нет или это id (его менять нельзя),
        он пропускается и об этом пишется предупреждение в лог.

    Returns:
        bool: True, если хотя бы один столбец получил новое значение,
        False, если все значения остались прежними или столбцы пропущены.
    """

    has_changes = False
    for column, val in new_data.items():
        
        # проверяем, есть ли такая колонка
        if column in old_data.__table__.columns and column != "id":

            # поулчаем занчение которые было до
            before_changes = getattr(old_data, column)

            setattr(old_data, column, val)

            # прояеряем изменилось ли оно
            after_changes = getattr(old_data, column)

            if before_changes != after_changes:
                has_changes = True

        else:
            logger.warning("Столбец не существует или его нельзя менять - %s", column)

    return has_changes






        

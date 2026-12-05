from . import app
from flask import render_template
from flask import redirect, url_for, request, jsonify, stream_with_context, Response
from .ai_agent import AIAgent
from . import utils
from .exceptions import AIError, UnexpectedError
import json
from pathlib import Path
from datetime import datetime
from .processors import ChatService
from .DataBase.core import ChatRepository
from .DataBase.models import Message, Chat
from sqlalchemy.exc import SQLAlchemyError
import logging

# логгер этого модуля, настройки берутся из data/logging_config.json
logger = logging.getLogger(__name__)

# получаем текущуию директорию
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

# объект для запросов к ИИ
ai_agent = AIAgent()
# запросы к БД для чатов и сообщений
chat_repository = ChatRepository()
# обработка чатов и сообщений перед записью в БД и после чтения из нее
chat_service = ChatService(chat_repository, ai_agent)


@app.errorhandler(SQLAlchemyError)
def handle_db_error(error):
    """Обработчик ошибок базы данных.

    Args:
        error (SQLAlchemyError): Исключение, связанное с базой данных.

    Returns:
        Response: Ответ с сообщением об ошибке и статусом 500.
    """
    return jsonify({"error": "Произошла ошибка базы данных. Пожалуйста, попробуйте позже."}), 500

@app.errorhandler(AIError)
def handle_ai_error(error):
    """Обработчик ошибок ИИ: отдает клиенту текст ошибки и ее код.

    Args:
        error (AIError): ошибка при запросе к ИИ.

    Returns:
        Response: json {"error": str} со статусом ошибки ИИ.
    """
    return jsonify({"error": error.message}), error.status_code

@app.errorhandler(UnexpectedError)
def handle_unexpected_error(error):
    """Обработчик непредвиденных ошибок: отдает клиенту общий текст.
    Подробности ошибки уже записаны в лог там, где она была поймана.

    Args:
        error (UnexpectedError): непредвиденная ошибка.

    Returns:
        Response: json {"error": str} со статусом ошибки (по умолчанию 500).
    """
    return jsonify({"error": error.message}), error.status_code

@app.route("/")
@app.route("/index")
def index():
    return render_template("authorization.html")

@app.route('/api/authorization', methods=['POST'])
def authorization():
    login = request.form.get('login')
    password = request.form.get('password')
    # пароль в лог не пишем
    logger.info("Попытка входа: %s", login)

    return redirect(url_for('index'))

@app.route('/api/userinput', methods=["POST"])
def user_input():
    """Сохраняет сообщение пользователя, отправляет его ИИ и стримит
    ответ клиенту. Ответ ИИ сохраняется в БД после окончания стрима.

    Returns:
        Response: стрим ответа ИИ (text/event-stream);
            {"error": str} со статусом 400, если неправильный формат данных;
            {"error": str, "message_saved": True} со статусом ошибки ИИ,
            если ИИ недоступен (сообщения при этом сохранены).
    """
    # получаем данные из формы:
    # ai_v, content, role, chat_id, message_time (все строками)
    data = request.form

    # распаковываем и приводим к нужным типам,
    # при неправильном формате отвечаем 400
    try:
        ai_v = data["ai_v"]
        content = data["content"]
        role = data["role"]
        # пустой chat_id - чат не открыт, сообщение не сохраняем,
        # но ИИ все равно отвечает
        chat_id = int(data["chat_id"]) if data["chat_id"] else None
        # время сообщения: "14:05:09" -> time(14, 5, 9)
        message_time = datetime.strptime(data["message_time"], "%H:%M:%S").time()

    except (KeyError, ValueError):
        return jsonify({"error": "Неправильный формат данных."}), 400

    chat_service.save_message(chat_id, role, content, ai_v, message_time)

    try:
        ai_stream = ai_agent.request(content, stream=True, model="perplexity/pplx-decider-v1.3:free")
    except AIError as error:

        # даже если ИИ недоступен, сохраняем сообщение с ошибкой в БД
        chat_service.save_ai_message(error.message, chat_id, ai_v)

        # высылаем подтвержденеие что сообщения сохранены и текст ошибки
        return jsonify({"error": error.message, "message_saved": True}), error.status_code

    # отдаем стрим клиенту и параллельно собираем ответ ИИ,
    # после окончания стрима ответ один раз сохраняется в БД
    stream = utils.stream_and_collect(
        ai_stream,
        on_finish=lambda ai_content: chat_service.save_ai_message(ai_content, chat_id, ai_v)
    )

    return Response(stream, mimetype='text/event-stream')


@app.route('/api/streamtest', methods=["POST"])
def test_stream():
    with open(DATA_DIR / "mark_test.txt", "r", encoding="utf-8") as f:
        data = f.read()

    genereator = (
        f"data: {json.dumps(data[i: i+3], ensure_ascii=False)}\n\n"
        for i in range(0, len(data) -3 , 3)
    )

    genereator = stream_with_context(genereator)

    return Response(genereator, mimetype='text/event-stream')

@app.route("/get_chats", methods=["GET"])
def send_chats():
    """Выдает клиенту список его чатов.

    Returns:
        json: Список словарей с данными о чатах.
    """
    chats = chat_service.get_chats()
    return jsonify({"data": chats})

@app.route("/get_chatdata", methods=["POST"])
def send_chat_data():
    """Отправляет все сообщения из чата клиенту.

    Returns:
        json: {"messages": list[dict]} - сообщения чата, от старых к новым;
            {"error": str} со статусом 400, если неправильный формат данных.
    """
    # получаем данные: {"chat_id": int}
    data: dict = request.get_json()

    # проверяем данные, при неправильном формате отвечаем 400
    try:
        chat_id = int(data["chat_id"])
    except (TypeError, KeyError, ValueError):
        return jsonify({"error": "Словарь неправильного формата."}), 400

    # получаем данные из БД
    messages = chat_service.get_chat_messages(chat_id)

    return jsonify({"messages": messages})

@app.route("/create_chat", methods=["POST"])
def create_chat():
    """Создает новый чат по первому сообщению пользователя.
    Название чата сначала временное (начало сообщения), настоящее
    клиент запрашивает отдельно через /get_annotation.
    Неправильный формат запроса (не json) обрабатывает сам Flask.

    Returns:
        json: {"chat_id": int} со статусом 201 - id нового чата;
            {"error": str} со статусом 400, если нет ключа content.
    """
    # получаем данные от пользователя: {"content": str}
    data: dict = request.get_json()

    # проверяем формат: словарь с ключом content,
    # текст приводим к строке на случай другого типа
    if isinstance(data, dict) and "content" in data.keys():
        content = str(data["content"])
    else:
        return jsonify({"error": "Словарь неправильного формата."}), 400

    # создаем чат
    chat_id = chat_service.create_chat(content)

    return jsonify({"chat_id": chat_id}), 201


@app.route('/get_annotation', methods=["POST"])
def generate_annotation():
    """Делает через ИИ название (аннотацию) чата по первому сообщению
    и сохраняет его в БД. Клиент вызывает этот маршрут сразу после
    /create_chat, не дожидаясь ответа, и по ответу меняет название
    чата в истории.

    Returns:
        json: {"updated_id": int, "annotation": str} со статусом 200 -
            id обновленного чата и его новое название;
            {"error": str} со статусом 400, если неправильный формат данных;
            {"error": str} со статусом 404, если чата с таким id нет.
    """
    # получаем данные: {"chat_id": int, "content": str}
    data: dict = request.get_json()

    # распаковываем, при неправильном формате отвечаем 400.
    try:
        content = str(data["content"])
        chat_id = int(data["chat_id"])

    except (TypeError, KeyError, ValueError):
        return jsonify({"error": "Словарь неправильного формата."}), 400

    # делаем новое название и сохраняем его
    updated_id, annotation = chat_service.create_annotation(
        chat_id,
        content,
    )

    # чата с таким id нет, ни одна строка не обновилась
    if updated_id is None:
        return jsonify({"error": "Чат с указанным id не найден."}), 404

    return jsonify({"updated_id": updated_id, "annotation": annotation}), 200

@app.route("/delete_chat", methods=["POST"])
def delete_chat():
    """Удаляет чат из БД по его id.

    Args:
        data (dict): {"id": int} - id чата для удаления.

    Returns:
        json: {"success": True} со статусом 200, если удаление прошло успешно;
            {"error": str} со статусом 400, если формат данных неверный;
            {"error": str} со статусом 404, если чат не найден.
    """
    data: dict = request.get_json()

    try:
        chat_id = int(data["id"])
    except (TypeError, KeyError, ValueError):
        return jsonify({"error": "Словарь неправильного формата."}), 400

    # удаляем чаты
    success = chat_service.delete_chat(chat_id)

    # проверяем что было удаленна хотябы 1 строка
    if not success:
        return jsonify({"error": "Чат с указанным id не найден."}), 404

    return jsonify({"success": True}), 200


@app.route("/get_models", methods=["GET"])
def load_models_data():

    # проверка что файл существует
    file_path = DATA_DIR / "models_catalog.json"
    if not file_path.exists():
        return jsonify({"error": "Нет данных о моделях на сервере. Попробуйте позже."}), 404
    
    with open(file_path, mode="r", encoding="utf-8") as f:
        models_data: dict = json.load(f)

    return jsonify(models_data)
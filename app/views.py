from . import app
from flask import render_template
from flask import redirect, url_for, request, jsonify, stream_with_context, Response
from .ai_agent import AIAgent
from . import utils
from .exceptions import AIError
import json
from pathlib import Path
from .processors import *
from .DataBase.models import Messages, Chat
from sqlalchemy.exc import OperationalError
import logging

# логгер этого модуля, настройки берутся из data/logging_config.json
logger = logging.getLogger(__name__)

# получаем текущуию директорию
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"

# объект для запросов к ИИ
ai_agent = AIAgent()


@app.errorhandler(OperationalError)
def handle_db_error(error):
    """Обработчик ошибок базы данных.

    Args:
        error (OperationalError): Исключение, связанное с базой данных.

    Returns:
        Response: Ответ с сообщением об ошибке и статусом 500.
    """
    return jsonify({"error": "Произошла ошибка базы данных. Пожалуйста, попробуйте позже."}), 500

@app.errorhandler(AIError)
def handle_ai_error(error):
    logger.debug("Сработала ошибка")

    # сохраняем сообщение об ошибке
    save_ai_message(
        error.message,
        request.form.to_dict()
    )
    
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
    
    # получаем данные из формы
    data = request.form.to_dict()
    try:
        save_message(data)
    except ValueError as error:
        return jsonify({"error": f"Некорректные входные данные {error}"}), 400
    # получаем текст из формы
    textarea = request.form.get('content')

    # отдаем стрим клиенту и параллельно собираем ответ ИИ,
    # после окончания стрима ответ один раз сохраняется в БД
    stream = utils.stream_and_collect(
        ai_agent.request(textarea, model="gpt-5.4-mini", stream=True),
        on_finish=lambda content: save_ai_message(content, data)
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
    chats = get_chats_from_db()
    return jsonify({"data": chats})

@app.route("/get_chatdata", methods=["POST"])
def send_chat_data():
    """Отправляет все сообщения из чата клиенту.

    Returns:
        json: Список словарей с данными о сообщениях чата.
    """
    chat_id = request.get_json()
    data_json = get_chat_data(chat_id)
    return jsonify(data_json)

@app.route("/create_chat", methods=["POST"])
def create_chat():
    """Создает новый чат, добавляя его в БД.

    Returns:
        json: id нового чата {"chat_id": int}, либо ошибка со статусом 500.
    """
    chat_id = create_new_chat_db()

    if chat_id is None:
        return jsonify({"error": "Не удалось создать чат"}), 500

    return jsonify({"chat_id": chat_id}), 201


# @app.route("/save_tmp", method=["POST"])
# def temp():
#     res = request.get_json()
#     res = 
#     with open("temp_mark.txt", mode="w", encoding="utf-8") as f:
#         f.write()
    
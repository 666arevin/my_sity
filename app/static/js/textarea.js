// div с текстом который ввел пользователь
const TextArea = document.querySelector('#user-prompt');
// блок ввода (поле для ввода, кнопки)
const ChatBlock = document.querySelector('.chat-block');
// кнопка которая отправлет текст и файлы на сервер
const SendButton = document.querySelector('#send-prompt')
// input в который пользователь может положить файл
const InputFiles = document.querySelector('#file-input')
// это блок который отвечает за позицианирование chat-block
const ChatWrapper = document.querySelector('.chat-wrapper')
// кнопка отмены запроса
const Cancel = document.querySelector('.cancellation')
// кнопка создания нового чата
const CreateChatButton = document.querySelector('#create-new-chat');
// это общий блок для чата
const ChatArea = document.querySelector('.chat-area');
// размер шрифта у пользователя
const rootFontSize = parseFloat(window.getComputedStyle(document.documentElement).fontSize);

const sleep = ms => new Promise(r => setTimeout(r, ms));


/**
 * Внешний вид окна чата: анимации, классы блока ввода,
 * кнопка отмены, счетчик запросов в истории чатов.
 * Никакой логики отправки здесь нет.
 */
class ChatAnimation {
    constructor() {
        // true, пока идет анимация SmoothAppearance,
        // в это время кнопка нового чата не работает
        this.Appearing = false;
    }

    /**
     * Включает анимацию загрузки у блока ввода.
     */
    StartSending() {
        ChatBlock.classList.add('sending');
    }

    /**
     * Убирает кнопку отмены и спиннер.
     */
    StopSending() {
        // спиннер остается, если ShowCancelButton не вызывался: сервер недоступен
        ChatBlock.classList.remove('no-response', 'sending');
    }

    /**
     * Убирает анимацию загрузки у ответа ИИ (если сервер ответил)
     * и показывает кнопку отмены.
     *
     * @param {Response | false} response -> ответ сервера, false если его еще нет
     */
    ShowCancelButton(response) {
        if (response && response.ok) {
            // удаляем анимацию загузки сообщения от ИИ
            const PlugEl = document.querySelector('#plug');
            const PlugParent = PlugEl.parentElement;
            const BeforHeight = PlugParent.offsetHeight;
            PlugEl.remove();
            // сообщение стало ниже, возвращаем эту высоту в отступ
            AdjustSpacer(PlugParent.offsetHeight - BeforHeight);
        }

        // показывает кнопку отмены
        ChatBlock.classList.remove('sending');
        ChatBlock.classList.add('no-response');
    }

    /**
     * Если текста в поле для ввода много, кнопки прижимаются к низу (big-area).
     */
    AdjustInputHeight() {
        if (TextArea.scrollHeight > 24) {
            ChatBlock.classList.add('big-area');
        }
        if (TextArea.scrollHeight < 40) {
            ChatBlock.classList.remove('big-area');
        }
    }

    /**
     * Плавно переводит окно в режим чата:
     * 1. блок ввода получает размеры как в активном окне (класс lowering)
     *    и плавно опускается вниз через margin-top;
     * 2. через 800 мс включаем active: плавно появляются фон, рамка и чат.
     *
     * @returns {Promise<void>} -> выполняется, когда добавлен active
     * (если окно уже активно, выполняется сразу)
     */
    SmoothAppearance() {
        if (ChatWrapper.classList.contains("active")) {
            return Promise.resolve();
        }
        this.Appearing = true;

        // размеры блока как в активном окне, но без фона и рамки
        ChatBlock.classList.add("lowering");

        // полная высота блока: offsetHeight (содержимое + padding + border)
        // и нижний margin
        const BlockStyle = getComputedStyle(ChatBlock);
        const BlockHeight = ChatBlock.offsetHeight + parseFloat(BlockStyle.marginBottom);

        // опускаем блок, чтобы его низ оказался в самом низу окна
        ChatBlock.style.marginTop = (ChatWrapper.clientHeight - BlockHeight) + "px";

        return new Promise(resolve => {
            setTimeout(() => {
                // вместе с lowering убираем и margin-top, анимации у margin в active нет,
                // а место над блоком сразу занимает chat-area, поэтому блок не сдвинется
                ChatBlock.classList.remove("lowering");
                ChatBlock.style.marginTop = "";
                ChatWrapper.classList.add("active");

                // анимация закончилась, кнопка нового чата снова работает
                this.Appearing = false;
                // chat-area теперь видна, у ее элементов можно мерить высоту
                resolve();
            },
            800
            );
        });
    }

    /**
     * Увеличивает на 1 количество запросов у открытого чата в истории чатов.
     * Меняется только текст на странице, в БД ничего не отправляется:
     * сервер сам считает запросы при загрузке чатов (/get_chats).
     * Если чата нет в истории (например, у пользователя нет сессии), ничего не делает.
     */
    IncrementCounter() {
        // 1 находим нужный элемент в истории чатов
        let ChatItem = document.querySelector(`#chat-${ChatArea.dataset.chatId}`);
        // 2 находим span в котором лежит текст
        let ChatItemSpan = ChatItem?.querySelector('.chat-item-span');
        if (!ChatItemSpan) {
            return;
        }
        // 3 достаем число из текста "Количество запросов: 3" и прибавляем 1
        let ReqCount = Number(ChatItemSpan.textContent.split(": ")[1]);
        ReqCount += 1;

        // 4 записываем результат
        ChatItemSpan.textContent = "Количество запросов: " + String(ReqCount);
    }
}


/**
 * Вывод сообщений в чат: сообщение пользователя, стрим ответа ИИ, ошибки.
 * Хранит данные текущего ответа ИИ (куда выводить, пришел ли текст).
 */
class ChatRender {
    constructor() {
        // .main-information ответа ИИ, создается в RenderMesseges
        this.AIMessege = null;
        // true, когда от ИИ пришел хотя бы один кусок текста
        this.Received = false;
        // недоделанный json из прошлого чанка, сеть может разрезать json посередине
        this.Tail = '';
    }

    /**
     * Отрисовывает сообщение пользователя и пустой ответ ИИ с анимацией загрузки,
     * сообщение пользователя поднимает в самый верх чата.
     * Данные прошлого ответа ИИ сбрасываются.
     *
     * @param {string} Text -> текст который ввел пользователь
     * @param {string} AIVersion -> название выбранного ИИ
     */
    RenderMesseges(Text, AIVersion) {
        // новый ответ ИИ, данные прошлого больше не нужны
        this.Received = false;
        this.Tail = '';

        const UserMessege = renderUserInput(Text);
        // создаем html обьект, куда будем складывать сообщения от ИИ
        renderAIInput(AIVersion);
        // сообщение пользователя должно оказаться в самом верху чата
        SetSpacer(UserMessege);
        ChatArea.scrollTo({
            top: ChatArea.scrollHeight,
            behavior: 'smooth'
        });

        // получаем ссылку на последние добавленное сообщение
        const MesId = GetMessegeId("ai");
        this.AIMessege = ChatArea.querySelector(`#AiMes-id-${MesId} .messege .main-information`);
    }

    /**
     * Достает текст ИИ из чанка и передает его в SmartBuffer.
     * Готовые теги выводятся на страницу.
     *
     * @param {string} chunk -> один или несколько json, разделенных \n\n
     */
    async RenderChunk(chunk) {
        // приклеиваем хвост из прошлого чанка и делим если пришо несколько чанков
        const ListChunks = (this.Tail + chunk).split("\n\n");
        // последний элемент - недоделанный json (или пустая строка, если json
        // закончился ровно на \n\n), оставляем его до следующего чанка
        this.Tail = ListChunks.pop();

        // в каждом чанке лежит json с контентом от ИИ
        for (const i of ListChunks) {
            // по данному пути лежит контент от ИИ
            const content = JSON.parse(i).choices[0].delta.content;
            this.Received = true;

            // SmartBuffer выдает результат когда был сформирован
            // окончательный тег
            const res = SmartBuffer(content, false);
            if (res) {
                RenderAIStream(res, this.AIMessege);
            }
            await sleep(1);
        }
    }

    /**
     * Выводит остаток текста из SmartBuffer после конца стрима.
     */
    async RenderRest() {
        // в конце стриимнга отправлеям спец конструкцию
        // чтобы получить все оставшиеся данные
        const res = SmartBuffer("", false, true);
        if (res) {
            RenderAIStream(res, this.AIMessege);
        }
        await sleep(1);
    }

    /**
     * Показывает ошибку в ответе ИИ. Сюда попадаем, если сервер недоступен
     * (fetch не смог подключиться), ответил ошибкой или пользователь отменил запрос.
     *
     * @param {Error} error -> пойманная ошибка
     */
    ShowError(error) {
        console.log(error);

        // ИИ уже начал отвечать: оставляем то, что он успел прислать
        if (this.Received) {
            return;
        }

        if (error.name === 'AbortError') {
            RenderAIError(this.AIMessege, 'Запрос отменён');
        } else if (error.status) {
            RenderAIError(this.AIMessege, error.message);
        } else {
            RenderAIError(this.AIMessege, "Нет доступа к ИИ или серверу")
        }
    }
}


/**
 * Логика чата: обработка нажатий, сборка данных, запросы к серверу,
 * чтение стрима. Внешний вид меняет через ChatAnimation,
 * сообщения выводит через ChatRender.
 */
class ChatLogic {
    /**
     * @param {ChatAnimation} Animation -> внешний вид окна чата
     * @param {ChatRender} Render -> вывод сообщений в чат
     */
    constructor(Animation, Render) {
        this.Animation = Animation;
        this.Render = Render;
        // true, пока отправляется сообщение, второе отправить нельзя
        this.Sending = false;
        // текст который ввел пользователь
        this.Text = null;
        // название ИИ которого выбрал пользовать
        this.AIVersion = null;
        // контроллер, через который отменяется запрос, null если запроса нет
        this.Controller = null;
    }

    /**
     * Обрабатывает нажатие на enter. Shift + enter переносит строку,
     * во время отправки enter тоже просто переносит строку.
     *
     * @param {KeyboardEvent} event -> объект самого события
     */
    OnEnter(event) {
        if (event.key !== 'Enter' || event.shiftKey || this.Sending) {
            return;
        }
        // блокирует перенос строки
        event.preventDefault();
        this.Send();
    }

    /**
     * Обрабатывает нажатие на кнопку отправки.
     *
     * @param {MouseEvent} event -> объект самого события
     */
    OnClick(event) {
        // блокирует дальнейшее взаимодействие браузера с этим событием
        event.preventDefault();
        if (this.Sending) {
            return;
        }
        this.Send();
    }

    /**
     * Забирает текст из поля для ввода и отправляет его.
     * Если поле для ввода пустое, ничего не делает.
     */
    Send() {
        const Text = TextArea.textContent;
        if (Text.trim().length == 0) {
            return;
        }
        // очищаем поле для ввода
        TextArea.textContent = '';

        // данные нового сообщения
        this.Text = Text;
        this.AIVersion = document.querySelector('#choose-ai').textContent;
        this.Controller = new AbortController();

        this.Process();
    }

    /**
     * Обрабатывает всю отправку сообщения по шагам.
     */
    async Process() {
        // как только пользователь нажал включается анимация загрузки
        // и блокируется отправка второго сообщения
        this.Sending = true;
        this.Animation.StartSending();

        // если окно уже активно, анимации нет, ждать нечего
        let Appearance = Promise.resolve();

        // если окно чата не активно, значит это первое сообщение нового чата:
        // создаем чат на сервере и делаем окно активным.
        if (!ChatWrapper.classList.contains('active')) {

            // запсукаем сразу анимацию и создаем чат на сервере
            Appearance = this.Animation.SmoothAppearance();
            await this.CreateNewChat();
        }
        const Form = this.BuildForm();

        // ждем active: в скрытой chat-area не работает скролл
        // и высота сообщений равна 0 (нужна в RenderAIStream)
        await Appearance;
        this.Render.RenderMesseges(this.Text, this.AIVersion);

        // ставим таймер через которое можно отмнить запрос к ИИ
        const Timer = setTimeout(() => {
            this.Animation.ShowCancelButton(false);
        }, 1500);

        try {
            const response = await fetch('/api/userinput', {
                method: 'POST',
                body: Form,
                signal: this.Controller.signal
            });

            if (!response.ok) {
                const data = await response.json();

                // при ошибке ИИ сообщение пользователя на сервере уже сохранено,
                // флаг есть только при ошибке ИИ в /api/userinput, при остальных
                // ошибках (400, БД, непредвиденная) счетчик не меняется
                if (data.message_saved) {
                    this.Animation.IncrementCounter();
                }

                const error = new Error(data.error);
                error.status = response.status;
                throw error;
            }

            // сервер ответил: убираем анимацию загрузки, показываем кнопку отмены
            window.clearTimeout(Timer);
            this.Animation.ShowCancelButton(response);

            // сервер ответил без ошибки, сообщение сохранено
            this.Animation.IncrementCounter();

            await this.ReadStream(response);

        } catch (error) {
            this.Render.ShowError(error);
        } finally {
            // если запрос упал раньше 1.5 с, таймер иначе покажет кнопку отмены
            window.clearTimeout(Timer);
            await this.Finish();
        }
    }

    /**
     * Отправляет на сервер запрос о создании нового чата.
     *
     * @returns {Promise<number | null>} -> id нового чата, null при ошибке
     */
    async CreateChatDB() {
        try {
            // отправляем запрос на сервер с текстом сообщения пользователя
            let response = await fetch('/create_chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    content: this.Text
                })
            });

            const data = await response.json();

            // проверяем получили ли мы нужный код
            if (!response.ok) {
                console.error(data.error);
                return null;
            }

            return data.chat_id;

        } catch (error) {
            console.error('Ошибка при создании чата:', error);
            return null;
        }
    }

    /**
     * Создает новый чат: на сервере (CreateChatDB) и сразу у клиента
     * в начале истории чатов. id нового чата запоминается в data-chat-id.
     */
    async CreateNewChat() {
        const NewChatId = await this.CreateChatDB();

        if (!NewChatId) {
            // чат не создался, сообщения этого чата не сохраняются
            delete ChatArea.dataset.chatId;
            return;
        }

        // запоминаем id активного чата
        ChatArea.dataset.chatId = NewChatId;

        // добавляем чат в историю (SideBar из chat_history.js)
        // с временным названием, как на сервере в create_chat
        SideBar.RenderChatItem({
            id: NewChatId,
            annotation: this.Text.slice(0, 30),
            req_count: 'Количество запросов: 0',
        });

        // делаем созданный чат активным в left bar
        document.querySelector(`#chat-${NewChatId}`)?.classList.add('active');

        // в фоне (без await) запрашиваем название чата от ИИ
        this.UpdateAnnotation(NewChatId, this.Text);
    }

    /**
     * Запрашивает у сервера название чата от ИИ (/get_annotation) и
     * подставляет его в историю чатов. Вызывается без await, при ошибке
     * остается временное название.
     *
     * @param {number} ChatId -> id чата, название которого обновляем
     * @param {string} Text -> первое сообщение пользователя в чате
     */
    async UpdateAnnotation(ChatId, Text) {
        try {
            // делаем запрос на создание аннотации
            const response = await fetch('/get_annotation', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    chat_id: ChatId,
                    content: Text
                })
            });

            const data = await response.json();

            // проверяем код ответа
            if (!response.ok) {
                console.error(data.error);
                return;
            }

            // находим нужный чат и проверяем, что его еще не удалили
            const ChatItem = document.querySelector(`#chat-${ChatId}`);
            if (!ChatItem) {
                return;
            }
            // название - первый текстовый узел в li, до <br> и span со счетчиком
            ChatItem.firstChild.textContent = data.annotation;

        } catch (error) {
            console.error('Ошибка при получении названия чата:', error);
        }
    }

    /**
     * Собирает данные сообщения для отправки на сервер.
     *
     * @returns {FormData} -> виртуальная форма с данными сообщения
     */
    BuildForm() {
        const Form = new FormData();
        Form.append('ai_v', this.AIVersion);
        Form.append('content', this.Text);
        Form.append('role', 'user');

        // id текущего открытого чата (хранится в атрибуте data-chat-id)
        // если чат еще не открыт, отправляем пустую строку
        Form.append('chat_id', ChatArea.dataset.chatId ?? '');

        // время отправки сообщения в формате ЧЧ:ММ:СС
        const now = new Date();
        const MessegeTime = [now.getHours(), now.getMinutes(), now.getSeconds()]
            .map(n => String(n).padStart(2, '0'))
            .join(':');
        Form.append('message_time', MessegeTime);

        return Form;
    }

    /**
     * Читает стрим ответа ИИ и передает его по частям в ChatRender.
     *
     * @param {Response} response -> ответ сервера
     */
    async ReadStream(response) {
        // открываем поток для чтения данных
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");

        // запускаем цикл для чтения чанков от ИИ
        while (true) {
            // читаем следующий чанк
            const { done, value } = await reader.read();

            // если подключение оборвалось, выходим из цикла
            if (done) {
                break;
            }

            const chunk = decoder.decode(value, { stream: true });
            try {
                await this.Render.RenderChunk(chunk);
            } catch (error) {
                console.log(error)
            }
        }
    }

    /**
     * Выводит остаток ответа ИИ и разблокирует отправку.
     */
    async Finish() {
        await this.Render.RenderRest();

        this.Animation.StopSending();
        this.Sending = false;
        this.Controller = null;
    }

    /**
     * Отменяет запрос к ИИ (кнопка отмены, переход в другой чат).
     * Если запроса нет, ничего не делает.
     */
    Abort() {
        this.Controller?.abort();
    }
}


// внешний вид окна чата
const Animator = new ChatAnimation();
// вывод сообщений в чат
const Renderer = new ChatRender();
// логика чата
const Chat = new ChatLogic(Animator, Renderer);

// скролл чата вниз
window.addEventListener('DOMContentLoaded', () => {
    ChatArea.scrollTop = ChatArea.scrollHeight;
});
TextArea.addEventListener('input', () => Animator.AdjustInputHeight());
SendButton.addEventListener('click', (event) => Chat.OnClick(event));
document.addEventListener('keydown', (event) => Chat.OnEnter(event));
// если ответа нет, даем пользователю право отменить запрос
Cancel.addEventListener('click', () => Chat.Abort());

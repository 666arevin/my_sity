// div с текстом который ввел пользователь
const TextArea = document.querySelector('#user-prompt');
const ChatBlock = document.querySelector('.chat-block ');

// скролл чата вниз
window.addEventListener('DOMContentLoaded', () => {
    ChatArea.scrollTop = ChatArea.scrollHeight;
});

// true, пока идет анимация ChatAreaSmoothAppearance,
// в это время кнопка нового чата не работает
let ChatAppearing = false;

/**
 * Плавно переводит окно в режим чата:
 * 1. блок ввода получает размеры как в активном окне (класс lowering)
 *    и плавно опускается вниз через margin-top;
 * 2. через 800 мс включаем active: плавно появляются фон, рамка и чат.
 *
 * @returns {Promise<void>} -> выполняется, когда добавлен active
 * (если окно уже активно, выполняется сразу)
 */
function ChatAreaSmoothAppearance() {
    if (ChatWrapper.classList.contains("active")) {
        return Promise.resolve();
    }
    ChatAppearing = true;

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
            ChatAppearing = false;
            // chat-area теперь видна, у ее элементов можно мерить высоту
            resolve();
        },
        800
        );
    });
}


function ShowCancelButton(response) {

    if (response && response.ok) {
        // удаляем анимацию загузки сообщения от ИИ
        const PlugEl = document.querySelector('#plug');
        PlugEl.remove();
    }
    
    // показывает кнопку отмены
    ChatBlock.classList.remove('sending');
    ChatBlock.classList.add('no-response');
}

function adjustHeight(el, ChatBlock) {

    if (el.scrollHeight > 24) {
        ChatBlock.classList.add('big-area');

    };

    if (el.scrollHeight < 40) {
        ChatBlock.classList.remove('big-area');
    };

};

TextArea.addEventListener('input', () => {
    adjustHeight(TextArea, ChatBlock);
});

// кнопка которая отправлет текст и файлы на сервер
const SendButton = document.querySelector('#send-prompt')
// input в который пользователь может положить файл
const InputFiles = document.querySelector('#file-input')
// это блок который отвечает за позицианирование chat-block
const ChatWrapper = document.querySelector('.chat-wrapper')
// кнопка отмены запроса
const Cancel = document.querySelector('.cancellation')
// размер шрифта у пользователя
const rootFontSize = parseFloat(window.getComputedStyle(document.documentElement).fontSize);


// обрабатывает нажатия на enter и enter + shift
function EnterHandlers(event) {
    if (event.key === 'Enter') {
        if (event.shiftKey) {
            return;
        } else if (TextArea.textContent.trim().length > 0) {
            processChatMessege(event);
            event.preventDefault();
        } else {
            event.preventDefault();
            return;
        };
    };
};

/**
 * 
 * @param {*} event -> объект самого события
 * @returns -> None
 */
function ClickHandlers(event) {
    // если пользователь ввел текст, отправляем сообщение на сервер
    if (TextArea.textContent.trim().length > 0) {

        // функция обработки отправки сообщения на сервер
        processChatMessege(event);
        // блокирует дальнейшее взаимодействие браузера с этим событием
        event.preventDefault();

    // елси поле для ввода пустое ничего не делаем
    } else {
        // блокирует дальнейшее взаимодействие браузера с этим событием
        event.preventDefault();
        return;
    }
}



function GetMessegeId() {
    // берем длин (количество сообщений в чате)
    let num = ChatArea.children.length
    
    return num
}

// это общий блок для чата
const ChatArea = document.querySelector('.chat-area');
// берем из html заготовку
let template = document.querySelector('#user-tpl');

/**
 * Функция renderUserInput отрисовывает сообщение пользователя на странице.
 * 
 * @param {string} text -> текст пользователя из поля для ввода
 * @param {string} mes_time -> время сообщения, если не указано, то берется текущее
 * @returns -> None
 */
function renderUserInput(text, mes_time = null) {
    // клонируем заготовку html чтобы не менять в коде
    const CloneTemplate = template.content.cloneNode(true);

    // ищем сервисный span для отображения время сообщения
    let span = CloneTemplate.querySelector('.service-information');
    // берем время сейчас
    let now = new Date()
    let time = now.toLocaleTimeString(('ru-RU', { timeZone: 'Europe/Moscow' }));

    // находим div в котром будет лежать основной текст пользователя
    const MessegeDiv = CloneTemplate.querySelector('.messege');
    // создаем span для сообщения пользователя и заполняем его
    const MainSpan = document.createElement('span');
    MainSpan.classList.add('mes-text');
    MainSpan.textContent = text;
    // вставляем span с текстом в самое начало контейнера div
    MessegeDiv.prepend(MainSpan);

    if (mes_time == null) {
        span.textContent = time.slice(0, -3);
    } else {
        span.textContent = mes_time;
    }

    // склонированную и отредактированную заготовка добавляем в блок чата
    ChatArea.appendChild(CloneTemplate);
    // создаем спец путой блок (::after у chat-area, высота в --spacer)
    ChatArea.style.setProperty('--spacer', '65.5rem');
    // скролим чат вниз
    ChatArea.scrollTop = ChatArea.scrollHeight;
}
/**
 * Создает контейнер для сообщения от ИИ с сервисной информацией.
 * Если передан контент, сразу выводит его на экран (сообщение из БД).
 * Если нет, создает пустой контейнер с анимацией загрузки (ждем стрим).
 *
 * @param {string} ai_agent -> версия ИИ, выводится в сервисной информации
 * @param {Element[] | null} content -> готовые html элементы ответа ИИ.
 * По умолчанию null.
 */
function renderAIInput(ai_agent, content = null) {
    // определяем нужные переменные
    // клонируем template
    const CloneTemplateAI = template.content.cloneNode(true);
    // Ищем сервисный span для отображения время сообщения
    let span = CloneTemplateAI.querySelector('span');
    // div в котром будет лежать текст ИИ
    const MessegeDiv = CloneTemplateAI.querySelector('.messege');


    // работаем с нашим макетом html
    // делаем span куда будет вставляться сообщение от ИИ
    const MainSpan = document.createElement('span');
    MainSpan.classList.add("main-information")

    if (content) {
        // контент уже есть (сообщение из БД), сразу выводим его
        MainSpan.append(...content);
    } else {
        // добавляем заглушку пока не придет ответ от ИИ
        const plug = document.createElement('div');
        plug.id = 'plug';

        for (let i = 0; i < 3; i++) {
            plug.appendChild(document.createElement('div'));
        }

        MainSpan.append(plug);
    }

    // добавляем элементы на страницу
    MessegeDiv.prepend(MainSpan);

    // сервисная информация - только версия ИИ, без времени
    span.textContent = ai_agent;


    // добавляем класс определяющий сообщения от ИИ
    const messegeArea = CloneTemplateAI.firstElementChild;
    messegeArea.classList.add('ai-messege-area');

    // получаем id сообщения
    let mes_id = GetMessegeId()
    // прибавляем 1 так как создаем новое сообщение
    mes_id += 1
    messegeArea.id = `id-${mes_id}`
    // добавляем полученный обьект с ответом ИИ на страницу
    ChatArea.appendChild(CloneTemplateAI);
    // скролим чат вниз
    ChatArea.scrollTo({
        top: ChatArea.scrollHeight,
        behavior: 'smooth'
    });
}
/**
 * Функция заменяет текст уже выведенного сообщения клиенту
 * на новый, указанный в text.
 * 
 * @param {*} text 
 */

const DParser = new DOMParser();
function RenderAIStream(text, CurrentMessege) {

    let BeforHeight = CurrentMessege.offsetHeight;

    // парсим сырой HTML
    const doc = DParser.parseFromString(text, 'text/html');
    const element = doc.body.firstChild;

    // добавляем нужные класс
    element.classList.add('content');

    // создаем элемент обертку
    const newChunk = document.createElement('div');
    newChunk.classList.add('chunk-wrapper');
    newChunk.appendChild(element);

    // вставляем текст внутрь элемента для отрисовки на странице
    CurrentMessege.appendChild(newChunk);
    requestAnimationFrame(() => {
        newChunk.classList.add('visible');
    });

    // насколько высота стала больше
    let HeightDiff = (CurrentMessege.offsetHeight - BeforHeight) / rootFontSize;
    
    // текущие размер нижнего отступа
    let CurrentPaddingB = parseFloat(ChatArea.style.getPropertyValue('--spacer'));
    // уменьшаем отступ насколько вырос текст
    ChatArea.style.setProperty('--spacer', (CurrentPaddingB - HeightDiff) + "rem");

}

function AbortFun(abortController) {
    abortController.abort();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Функция processChatMessege обрабатывает логку отправки сообщения,
 * введенного пользователем.
 * 
 * @param {*} event -> сам объект события (нажатие на кнопку отправки)
 */
async function processChatMessege(event) {
    
    // создаем контроллер для await
    let abortController = new AbortController()

    // сразу снимаем все слушатели чтобы пользователь не мог отправить 2 запроса 
    SendButton.removeEventListener('click', ClickHandlers);
    document.removeEventListener('keydown', EnterHandlers);

    // блокирует дальнейшее взаимодействие браузера с этим событием
    event.preventDefault()

    // как только пользователь нажал включается анимация загрузки
    ChatBlock.classList.add('sending');

    // если окно чата не активно, значит это первое сообщение нового чата:
    // создаем чат на сервере
    if (!ChatWrapper.classList.contains('active')) {

        await CreateNewChat();
    }
    // делаем чат активным если еще нет.
    // не ждем сразу: пока идет анимация, собираем данные формы
    const Appearance = ChatAreaSmoothAppearance();

    // текст который ввел пользователь, очищаем поле для ввода
    const Text = TextArea.textContent;
    TextArea.textContent = '';

    // создаем виртуальную форму
    const formData = new FormData();
    // собираем данные и доавбляем их в форму
    // название ИИ которого выбрал пользовать 
    const ai_v = document.querySelector('#choose-ai').textContent;

    formData.append('ai_v', ai_v);
    formData.append('content', Text);
    formData.append('role', 'user');

    // id текущего открытого чата (хранится в атрибуте data-chat-id)
    // если чат еще не открыт, отправляем пустую строку
    const chat_id = ChatArea.dataset.chatId ?? '';
    formData.append('chat_id', chat_id);

    // время отправки сообщения в формате ЧЧ:ММ:СС
    const now = new Date();
    const message_time = [now.getHours(), now.getMinutes(), now.getSeconds()]
        .map(n => String(n).padStart(2, '0'))
        .join(':');
    formData.append('message_time', message_time);

    // ждем active: в скрытой chat-area не работает скролл
    // и высота сообщений равна 0 (нужна в RenderAIStream)
    await Appearance;

    // отрисовываем сообщение пользователя на странице
    renderUserInput(Text);
    // создаеv html обьект, куда будем складывать сообщения от ИИ
    renderAIInput(ai_v)
    // получаем ссылку на последние добавленное сообщение
    const mes_id = GetMessegeId();
    let CurrentMessege = ChatArea.querySelector(`#id-${mes_id}`);
    CurrentMessege = CurrentMessege.querySelector(".messege").querySelector(".main-information");

    // ставим таймер через которое можно отмнить запрос к ИИ
    const chatTimeout = setTimeout(() => {
        ShowCancelButton(false);
    }, 1500);

    // если ответа нет, даем пользователю право отменить запрос
    Cancel.addEventListener('click', AbortFun.bind(null, abortController));

    // делаем запрос на сервер с отправкой данных
    try {
        await sleep(1000);
        let response = await fetch('/api/userinput', { method: 'POST', body: formData, signal: abortController.signal });
        
        window.clearTimeout(chatTimeout);
        // показываем кнопку отмены
        ShowCancelButton(response);
        
        // открываем поток для чтения данных
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");

        // запускаем цикл для чтения чанков от ИИ
        while (true) {
            // читаем следующий чанк
            const { done, value } = await reader.read();

            const chunk = decoder.decode(value, { stream: true });

            // если подключение оборвалось, выходим из цикла
            if (done) {
                break;
            }
            try {
                // делим если пришо несколько чанков (chunk - string)
                let list_chunks = chunk.split("\n\n");
                
                // убираем последний элемент списка, так как он всегда пустой
                list_chunks.pop();
                
                // проходимся по списку, где 1 элемент - 1 чанк
                // в каждом чанке лежит json с контентом от ИИ
                for (let i of list_chunks) {
                    
                    // парсим json в словарь
                    let dict_chunck = JSON.parse(i);
                    

                    // // по данному пути лежит контент от ИИ
                    let content = dict_chunck.choices[0].delta.content;
                    
                    res = SmartBuffer(content, false);
                    
                    // SmartBuffer выдает результат когда был сформирован
                    // окончательный тег
                    if (res) {
                        RenderAIStream(res, CurrentMessege);
                    }
                    await sleep(1);
                    
                };
            } catch (error) {
                console.log(error)
            };
        };
        
    } catch (error) {
        console.log(error);

        // html = `<span class="error">Запрос был прерван пользователем</span>`;
        // renderAIInput(html, "ChatGPT");
    } finally {
        // в конце стриимнга отправлеям спец конструкцию
        // чтобы получить все оставшиеся данные
        res = SmartBuffer("", false, true);   
        if (res) {
            RenderAIStream(res, CurrentMessege);
        }
        await sleep(1);
        
        // убираем кнопку отмены запросы
        ChatBlock.classList.remove('no-response');
    }

    Cancel.removeEventListener('click', AbortFun)
    SendButton.addEventListener('click', ClickHandlers);
    document.addEventListener('keydown', EnterHandlers);
};

SendButton.addEventListener('click', ClickHandlers);
document.addEventListener('keydown', EnterHandlers);


// создание нового чата
// кнопка создания нового чата
const CreateChatButton = document.querySelector('#create-new-chat');


/**
 * Отправляет на сервер запрос о создании нового чата.
 *
 * @returns {Promise<number | null>} -> id нового чата, null при ошибке
 */
async function CreateChatDB() {
    try {
        let response = await fetch('/create_chat', { method: 'POST' });
        const data = await response.json();

        if (!response.ok) {
            console.log(data.error);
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
async function CreateNewChat() {
    const NewChatId = await CreateChatDB();

    if (!NewChatId) {
        // чат не создался, сообщения этого чата не сохраняются
        delete ChatArea.dataset.chatId;
        return;
    }

    ChatArea.dataset.chatId = NewChatId;

    // добавляем чат в историю (renderChatItem из chat_history.js),
    // данные такие же, как создает сервер в create_new_chat_db
    renderChatItem({
        id: NewChatId,
        annotation: 'Новый чат',
        req_count: 'Количество запросов: 1',
    });
}

CreateChatButton.addEventListener(
    'click',
    () => {
        // пока окно переходит в режим чата, новый чат не создаем
        if (ChatAppearing) {
            return;
        }

        ChatWrapper.classList.remove('active');
        // возвращаем блок ввода на место
        ChatBlock.classList.remove('lowering');
        ChatBlock.style.marginTop = '';
        // очищаем блок чата от старых сообщений и нижнего отступа
        ChatArea.innerHTML = '';
        ChatArea.style.removeProperty('--spacer');
        // возвращаем прозрачность из css (0), чтобы чат снова плавно появился
        ChatArea.style.opacity = '';
    });


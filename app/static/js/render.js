// функции отрисовки сообщений в чате

// берем из html заготовку
let template = document.querySelector('#user-tpl');

function GetMessegeId(MesType) {
    let num = Number();
    if (MesType == "ai") {
        // берем длин (количество сообщений в чате)
        num = ChatArea.querySelectorAll('.ai-messege').length;
    } else if (MesType == "user") {
        num = ChatArea.querySelectorAll('.user-messege').length;
    } else {
        console.log("Не был передан корректный параметр.");
    }
    
    
    return num;
}

/**
 * Функция renderUserInput отрисовывает сообщение пользователя на странице.
 * 
 * @param {string} text -> текст пользователя из поля для ввода
 * @param {string} mes_time -> время сообщения, если не указано, то берется текущее
 * @returns {Element} -> добавленное сообщение (.messege-area)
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

    // сам элемент сообщения, после appendChild заготовка станет пустой
    const MessegeArea = CloneTemplate.firstElementChild;
    // добавляем класс определяющий сообщения от пользователя
    MessegeArea.classList.add('user-messege');

    // добавляем сообщению id
    let UserMessegeId = GetMessegeId("user") + 1;
    MessegeArea.id = `UserMes-id-${UserMessegeId}`;

    // склонированную и отредактированную заготовка добавляем в блок чата
    ChatArea.appendChild(CloneTemplate);
    // скролим чат вниз
    ChatArea.scrollTop = ChatArea.scrollHeight;

    return MessegeArea;
}

/**
 * Задает высоту пустого блока в конце чата (::after, --spacer) так,
 * чтобы при прокрутке вниз сообщение оказалось в самом верху chat-area,
 * а старые сообщения ушли выше. От границы его отделяет padding .messege-area.
 * Считает, что ниже сообщения пользователя стоит только ответ ИИ.
 *
 * @param {Element} UserMessege -> сообщение пользователя (.user-messege), которое будет вверху
 */
function SetSpacer(UserMessege) {
    // ответ ИИ идет сразу после сообщения пользователя (его может не быть)
    const AIMessege = UserMessege.nextElementSibling;
    // высота сообщения пользователя и ответа ИИ вместе
    const ContentBelow = UserMessege.offsetHeight + (AIMessege?.offsetHeight ?? 0);

    // отступ добивает это до высоты видимой части чата
    const Spacer = Math.max((ChatArea.clientHeight - ContentBelow) - 1, 0);
    ChatArea.style.setProperty('--spacer', (Spacer / rootFontSize) + 'rem');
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
    messegeArea.classList.add('ai-messege');

    // получаем id сообщения
    let mes_id = GetMessegeId("ai") + 1;
    messegeArea.id = `AiMes-id-${mes_id}`;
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

    // уменьшаем отступ на столько, на сколько вырос текст
    AdjustSpacer(CurrentMessege.offsetHeight - BeforHeight);
}

/**
 * Меняет высоту пустого блока в конце чата (--spacer) на столько, на сколько
 * изменилась высота ответа ИИ: сообщение пользователя остается вверху чата.
 *
 * @param {number} HeightDiff -> на сколько px выросло содержимое
 * (отрицательное число, если уменьшилось)
 */
function AdjustSpacer(HeightDiff) {
    const CurrentSpacer = parseFloat(ChatArea.style.getPropertyValue('--spacer')) || 0;
    // меньше нуля отступ быть не может
    const NewSpacer = Math.max(CurrentSpacer - HeightDiff / rootFontSize, 0);
    ChatArea.style.setProperty('--spacer', NewSpacer + 'rem');
}

/**
 * Показывает в сообщении ИИ текст ошибки, убирает анимацию загрузки.
 *
 * @param {Element} CurrentMessege -> .main-information сообщения ИИ
 * @param {string} text -> текст ошибки
 */
function RenderAIError(CurrentMessege, text) {
    const BeforHeight = CurrentMessege.offsetHeight;

    // убираем анимацию загрузки, если она еще есть
    CurrentMessege.querySelector('#plug')?.remove();

    const ErrorSpan = document.createElement('span');
    ErrorSpan.classList.add('error');
    ErrorSpan.textContent = text;
    CurrentMessege.append(ErrorSpan);

    AdjustSpacer(CurrentMessege.offsetHeight - BeforHeight);
}

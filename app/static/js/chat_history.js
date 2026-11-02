// Находим наш список в HTML
const listContainer = document.getElementById('chat-history');

/**
 * Создает элемент чата (li.chat-item) и добавляет его в самое начало
 * истории чатов.
 *
 * @param {{id: number, annotation: string, req_count: string}} chat -> данные чата
 */
function renderChatItem(chat) {
	// Создаем элемент списка li
	const li = document.createElement('li');
	li.className = 'chat-item'; // Даем класс для CSS
	li.id = 'chat-' + chat.id; // Даем id для взаимодействия

	// Наполняем его внутренностями (шаблонная строка)
	li.innerHTML = chat.annotation + "<br><span class='chat-item-span'>" + chat.req_count + "</span>"

	// Кладем готовый li в начало нашего ul
	listContainer.prepend(li);
	listContainer.prepend(document.createElement('hr'));
}

// функция получает чаты и отрисовывает их в виде списка
async function renderChats() {
	try {
		// получаем чаты с сервера
		let response = await fetch('/get_chats')


		// Очищаем список на всякий случай
		listContainer.innerHTML = '';

		if (!response.ok) {
			ErrorJson = await response.json()

			const li = document.createElement('li');
			li.className = 'chat-item-error'; // Даем класс для CSS
			li.id = 'chat-error' // Даем id ошибки

			// Наполняем его внутренностями (шаблонная строка)
			li.innerHTML = "Ошибка загрузки чатов" + "<br><span class='chat-item-span'>" + "</span>"

			// Кладем готовый li внутрь нашего ul
			listContainer.appendChild(li);

			// логируем ошибку в консоль для отладки
			console.log(ErrorJson.error);

		} else {
			// распаковываем данные с сервера
			let Chats = await response.json()
			Chats = Chats.data

			// Пробегаемся по каждому чату в списке и отрисовываем его
			Chats.forEach(chat => renderChatItem(chat));
		}

	} catch (error) {
		console.error('Ошибка при загрузке чатов:', error);
		return;
	}


}

// Запускаем отрисовку!
renderChats();


// взаимодействие с чатами, открытие чатов и их отрисовка
// это все чаты
const ChatHistoryItems = document.querySelectorAll("chat-item")
// берем из html заготовку и кланируем ее
let Template = document.querySelector('#user-tpl');
const CloneTemplate = Template.content.cloneNode(true);


/**
 * Парсит markdown ответа ИИ из БД в html. Каждый тег верхнего уровня
 * оборачивается в div.chunk-wrapper, как при стриминге.
 *
 * @param {string} markdown -> текст ответа ИИ в формате markdown
 * @returns {Element[]} -> список оберток с html элементами
 */
function ParseAIContent(markdown) {
	// парсим markdown в html (marked из parser.js)
	const html = marked.parse(markdown);
	// превращаем html строку в элементы (DParser из textarea.js)
	const doc = DParser.parseFromString(html, 'text/html');

	// оборачиваем каждый тег в отдельный элемент обертку
	return Array.from(doc.body.children).map(element => {
		// добавляем нужный класс, как при стриминге
		element.classList.add('content');

		// создаем элемент обертку
		const newChunk = document.createElement('div');
		newChunk.classList.add('chunk-wrapper');
		newChunk.classList.add('visible');
		newChunk.appendChild(element);

		return newChunk;
	});
}

async function OpenChat(event) {
	// проверяем что клик именно по элементу
	if (!event.target.classList.contains("chat-item")) {
		return;
	} else if (event.target.id == "chat-error") {
		return;
	} else {
		// делаем окно чата активным, если оно еще не активно.
		// не ждем сразу: пока идет анимация, загружаем сообщения
		const Appearance = ChatAreaSmoothAppearance();
		// очищаем чат
		ChatArea.innerHTML = '';
		// получаем id чата
		let ChatId = event.target.id.split("-")[1];
		// запоминаем id открытого чата в блоке чата (атрибут data-chat-id)
		ChatArea.dataset.chatId = ChatId;

		try {
			let ChatData = await fetch(
				'/get_chatdata', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(ChatId)
			});
			ChatData = await ChatData.json();

			// ждем active: в скрытой chat-area высота сообщений равна 0
			await Appearance;

			ChatData.forEach(mes => {
				if (mes.role == 'user') {
					renderUserInput(mes.content, mes.message_time);
				} else {
					// сообщение из БД: парсим markdown в html и сразу выводим
					const ParsedContent = ParseAIContent(mes.content);
					renderAIInput(mes.ai_v, ParsedContent);
				}
			});

			// уменьшаем нижний отступ на высоту последнего ответа ИИ,
			// как это делает RenderAIStream при стриминге
			const LastMessege = ChatArea.lastElementChild;
			if (LastMessege && LastMessege.classList.contains('ai-messege-area')) {
				// высота текста ответа ИИ в rem
				const LastContent = LastMessege.querySelector('.main-information');
				const LastHeight = LastContent.offsetHeight / rootFontSize;

				// текущий нижний отступ
				const CurrentPaddingB = parseFloat(ChatArea.style.getPropertyValue('--spacer'));
				// отступ не может быть отрицательным
				ChatArea.style.setProperty('--spacer', Math.max(CurrentPaddingB - LastHeight, 0) + "rem");
			}
		} catch (error) {
			console.error('Ошибка при загрузке данных чата:', error);
		}

	}
}

listContainer.addEventListener("click", (event) => OpenChat(event))
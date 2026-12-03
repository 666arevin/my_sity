const TableWrap = document.querySelectorAll('.table-wrap, .first-drop-list');

function activescroll (event) {
    event.target.classList.add('scroll');
}

function passivescroll (event) {
    event.target.classList.remove('scroll');
}

for (const i of TableWrap) {
    i.addEventListener('mouseenter', activescroll);
    i.addEventListener('mouseleave', passivescroll);
}

// элементы, у которых полоса прокрутки прячется в состоянии покоя
// это поле где пользователь вводит промпт, основной оверлей и выпадающий список
const AutoHideScroll = document.querySelectorAll('#user-prompt, .chat-area, .first-drop-list');
// через сколько мс покоя прятать полосу прокрутки
const ScrollHideDelay = 1000;
// за сколько мс полоса плавно исчезает
const ScrollFadeDuration = 500;


for (const el of AutoHideScroll) {

    // привязываем собятие к элементам
    el.addEventListener('scroll', () => ScrollOpacity(el));
}

/**
 * Показывает полосу прокрутки элемента и запускает таймер её скрытия.
 * Если прокрутка продолжается, таймер перезапускается, и полоса остаётся
 * видимой. Через ScrollHideDelay мс покоя запускается плавное исчезание (Fade).
 *
 * @param {HTMLElement} el -> элемент, у которого показываем полосу прокрутки
 */
function ScrollOpacity(el) {
    // таймеры храним на самом элементе (el.HideTimer, el.FadeFrame):
    // у каждого элемента они свои и сохраняются между вызовами функции

    // при прокрутке останавливаем исчезание и показываем полосу
    cancelAnimationFrame(el.FadeFrame);
    el.style.setProperty('--thumb-alpha', 1);

    // перезапускаем таймер: полоса спрячется через ScrollHideDelay мс покоя
    clearTimeout(el.HideTimer);

    el.HideTimer = setTimeout(() => {
        const start = performance.now();

        el.FadeFrame = requestAnimationFrame((now) => Fade(now, start, el));

    }, ScrollHideDelay)
}

/**
 * Один кадр плавного исчезания полосы прокрутки. Уменьшает --thumb-alpha
 * от 1 до 0 за ScrollFadeDuration мс и сама запрашивает следующий кадр,
 * пока полоса не станет полностью прозрачной.
 *
 * @param {number} now -> время текущего кадра (передаёт requestAnimationFrame)
 * @param {number} start -> время начала исчезания (performance.now())
 * @param {HTMLElement} el -> элемент, у которого прячем полосу прокрутки
 */
function Fade(now, start, el) {
    // считаем насколько надо уменьшить прозрачность
    const progress = Math.min((now - start) / ScrollFadeDuration, 1);
    // записываем новый уровень прозрачности
    el.style.setProperty('--thumb-alpha', 1 - progress);

    if (progress < 1) {
        el.FadeFrame = requestAnimationFrame((now) => Fade(now, start, el));
    }
}

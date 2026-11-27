export function createWeatherControl({ element, onSelect }) {
  const document = element.ownerDocument;
  const trigger = element.querySelector('.weather-trigger');
  const label = trigger.querySelector('.weather-current');
  const options = element.querySelector('#winter-weather-options');
  const choices = Array.from(options.querySelectorAll('button[data-mode]'));
  let selected = choices.find(choice => choice.getAttribute('aria-pressed') === 'true');

  function showOptions(open) {
    options.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
  }

  function toggle(event) {
    const opening = options.hidden;
    showOptions(opening);
    if (opening && event.detail === 0) selected.focus();
  }

  function choose(event) {
    const choice = event.target.closest('button[data-mode]');
    if (!choice || !options.contains(choice)) return;
    showOptions(false);
    if (choice !== selected) {
      selected.setAttribute('aria-pressed', 'false');
      selected = choice;
      selected.setAttribute('aria-pressed', 'true');
      label.textContent = selected.textContent;
      trigger.setAttribute('aria-label', `天气模式，当前${selected.textContent}`);
      onSelect(selected.dataset.mode);
    }
    trigger.focus({ preventScroll: true });
  }

  function keys(event) {
    if (options.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      showOptions(false);
      trigger.focus({ preventScroll: true });
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const index = choices.indexOf(document.activeElement);
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const next = index === -1 ? choices.indexOf(selected) : (index + direction + choices.length) % choices.length;
      choices[next].focus();
    }
  }

  function dismissOutside(event) {
    if (!options.hidden && !element.contains(event.target)) showOptions(false);
  }

  function dismissOnBlur(event) {
    if (event.relatedTarget && !element.contains(event.relatedTarget)) showOptions(false);
  }

  trigger.addEventListener('click', toggle);
  options.addEventListener('click', choose);
  element.addEventListener('keydown', keys);
  element.addEventListener('focusout', dismissOnBlur);
  document.addEventListener('pointerdown', dismissOutside);

  return {
    setVisible(visible) {
      if (element.hidden === !visible) return;
      element.hidden = !visible;
      if (!visible) showOptions(false);
    },
    dispose() {
      trigger.removeEventListener('click', toggle);
      options.removeEventListener('click', choose);
      element.removeEventListener('keydown', keys);
      element.removeEventListener('focusout', dismissOnBlur);
      document.removeEventListener('pointerdown', dismissOutside);
      showOptions(false);
      element.hidden = true;
    },
  };
}

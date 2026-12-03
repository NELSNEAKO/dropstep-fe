import { reactive, ref } from 'vue';

/**
 * Field errors from the API ({ fields: { name: '...', 'sizes.0.stock': '...' } }) plus a form
 * alert. Errors for fields the form doesn't show (`known`) are shown in the alert instead.
 */
export function useFormErrors() {
  const fields = reactive({});
  const alert = ref('');
  const alertEl = ref(null);

  function clear() {
    for (const k of Object.keys(fields)) delete fields[k];
    alert.value = '';
  }

  function apply(err, known = () => true) {
    clear();
    const unplaced = [];
    for (const [key, msg] of Object.entries(err.fields || {})) {
      if (known(key)) fields[key] = msg;
      else if (known(key.split('.')[0])) fields[key.split('.')[0]] = msg;
      else unplaced.push(msg);
    }
    alert.value = unplaced.length
      ? unplaced.join(' ')
      : err.message === 'Validation failed'
        ? 'Please fix the highlighted fields.'
        : err.message;
    alertEl.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  return { fields, alert, alertEl, clear, apply };
}

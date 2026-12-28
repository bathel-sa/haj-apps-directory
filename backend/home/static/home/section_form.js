// section_form.css hides the fields that the chosen type does not use.
document.addEventListener('DOMContentLoaded', () => {
  const type = document.getElementById('id_type');
  if (!type) return;
  const sync = () => { document.body.dataset.sectionType = type.value; };
  type.addEventListener('change', sync);
  sync();
});

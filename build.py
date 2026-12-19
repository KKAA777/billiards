"""Regenerate the self-contained page from the editable source files."""
from pathlib import Path
root = Path(__file__).resolve().parent
src = root / 'src'
template = (src / 'template.html').read_text(encoding='utf-8')
for name in ['PHYSICS', 'APP']:
    template = template.replace('/*' + name + '*/', (src / (name.lower() + '.js')).read_text(encoding='utf-8'))
(root / 'index.html').write_text(template, encoding='utf-8')

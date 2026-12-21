"""Arma el prototipo simple a partir de ../prototipo/fuente más simple.js. Uso: python build.py"""
import pathlib, re
AQUI = pathlib.Path(__file__).parent
F = AQUI.parent / 'prototipo' / 'fuente'
orden = re.search(r'F=\((.*?)\)', (F / 'build.py').read_text(encoding='utf-8')).group(1)
archivos = re.findall(r"'([^']+)'", orden)
lee = lambda p: p.read_text(encoding='utf-8')
js = ''.join(lee(F / a) for a in archivos)

# Ajustes de texto: cada uno debe existir una sola vez, para enterarse si cambia el original
CAMBIOS = [
    ("const KEY='nexo-quipu-1'", "const KEY='nexo-simple-1'"),            # no comparte datos con el prototipo grande
    ("({v:'web',tab:'web',", "({v:'est',tab:'inicio',"),                    # abre en el aula, no en la web de ventas
    ("if(BXL)return 5;", "return 5;"),                                      # ningún nivel se vende aparte
    ("[['bancos','Precios por tema']]", "[]"),
    ("Ver los 57 tipos','o')", "Ver todos los tipos','o')"),
    ("No afecta su avance y no pide pago.", "No afecta su avance."),
    ("La plataforma con la marca de tu cliente", "Colores y logo"),
    ("Todo cambia al instante, en todas las pantallas. Los clientes de ejemplo son ficticios.", "Todo cambia al instante, en todas las pantallas."),
    ('<span class="b k y">S/ 12</span>', '<span class="b k y">Continuar</span>'),
    ("Trae los estilos del cliente", "Trae los estilos de tu institución"),
    ("'Uno de los 57 tipos, sin nota'", "'Uno de los tipos de actividad, sin nota'"),
]
for a, b in CAMBIOS:
    assert js.count(a) == 1, (js.count(a), a)
    js = js.replace(a, b)

cabeza = lee(F / 'head.html')
estilo = '<style>' + lee(F / 'ml.css') + '</style>\n<style>' + lee(AQUI / 'simple.css') + '</style>\n'
libreria = '<script>/* MathLive 0.111.4, licencia MIT, (c) Arno Gourdol */' + lee(F / 'ml.js') + '</script>\n'
html = cabeza + estilo + libreria + '<script>{\n' + js + '\n' + lee(AQUI / 'simple.js') + '}</script>\n</body>\n</html>\n'
(AQUI / 'NexoSkill_Prototipo_Simple.html').write_text(html, encoding='utf-8', newline='\n')
print('Listo:', len(html) // 1024, 'KB')

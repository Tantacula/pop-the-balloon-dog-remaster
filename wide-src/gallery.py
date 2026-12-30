"""Compile an offline side-by-side browser for the real engine frames."""
import json, csv, base64, struct
from pathlib import Path
src=Path(__file__).resolve().parent
root=src.parent/'Gallery'
world=root/'World'
groups=[]
def group(name,a,b=None):
    if isinstance(a,int):a=list(range(a,(b or a)+1))
    groups.append([name,a])
group('Кот',411,438)
group('Дикобраз',460,467)
group('Улей',34,49)
group('Большой рой',50,59)
group('Батарейка',22,33)
group('Машинка',69,80)
group('Связка спичек',439,450)
group('Петарда',385,391)
group('Пила',483,492)
group('Кнопка',493,495)
group('Шары и направления',[376,377,392,509,472,473,474,475])
group('Вибрация',[399,478,508])
group('Хлопок шаров',[393,394,476,477,506,507,453])
group('Луна',455)
group('Заставка',497,502)
group('Меню',[451,452,454])
group('Клавиши',378,384)
group('Подсказки и правила',[400,401])
group('Титры и анонс',[68,496])
group('Шутки',402,410)
group('Победа',503,505)
group('Издатели',[64,65,66,67,514,515,516,517,518,519])
for name,start in [('Синий',60),('Зелёный',395),('Оранжевый',456),('Фиолетовый',468),('Красный',479),('Жёлтый',510)]:
    group('Переход • '+name,start,start+3)
translations={'Bark':'Лай','Chase tail':'Погоня за хвостом','Inflator':'Машинка','Fall':'Падение','Tumble':'Кувырок',
    'Fly':'Полёт','Jump':'Прыжок','Tail':'Хвост','Sit and scratch':'Почёсывание','Turn':'Поворот',
    'Back left':'↖','Back right':'↗','Front left':'↙','Front right':'↘'}
for row in list(csv.reader((root/'Clips.csv').read_text(encoding='utf-8-sig').splitlines()))[1:]:
    name=' '.join(translations[k] for k in row[0].split(' / '))
    group('Пёс • '+name,int(row[1]),int(row[2]))
group('Пёс • Хлопок',338,340)
assert sorted(i for _,ids in groups for i in ids)==list(range(22,520))
data={}
scenes={int(r['Resource']):r for r in csv.DictReader((world/'Scenes.csv').read_text().splitlines())}
for line in (world/'layout.tsv').read_text().splitlines():
    num,name,*vals=line.split('\t')
    i=int(num);w,h,x,y,a,b=map(int,vals)
    orig=(src/'check'/'original'/f'{i:03}.png').read_bytes()
    assert struct.unpack_from('>2I',orig,16)==(w,h)
    assert (world/'Frames'/f'{i:03}.png').is_file()
    info=scenes.get(i,{})
    models=[]
    if info:
        models.append(['World/Models/'+info['Blend'],info['Blend']+' · '+info['Frame']])
        if info['GLB']:models.append(['World/GLB/'+info['GLB']+'.glb','GLB'])
    if 81<=i<=375 and not 338<=i<=340:models.append(['Game Poses.blend','Game Poses · '+str(i)])
    data[i]=[name,w,h,x-1,y-1,a+2,b+2,base64.b64encode(orig).decode('ascii'),models]
template=(src/'gallery.html').read_text(encoding='utf-8')
def encode(o):return json.dumps(o,ensure_ascii=False,separators=(',',':'))
output=template.replace('/*CLIPS*/',encode(groups)).replace('/*FRAMES*/',encode(data))
(root/'Gallery.html').write_text(output,encoding='utf-8')
print(len(groups),'groups,',len(data),'frames, gallery ready')

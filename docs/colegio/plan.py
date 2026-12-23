import json
from collections import deque
N=96
# suelos: (x0,y0,x1,y1,color,tipo)
floors=[(9,9,36,24,'#2f6b3c','futbol'),(38,9,45,24,'#c8743f','tierra'),(47,9,64,24,'#7d9a68','tenis'),(66,9,73,24,'#3f6fb0','padel'),
(10,26,25,36,'#b4513f','pista'),(43,27,48,33,'#4f8a4a','minipista'),(43,34,49,36,'#c98a5e','terraza'),(51,26,62,39,'#d9c7ad','playa'),
(17,65,25,75,'#4c9a4a','cesped'),(57,65,67,75,'#a9a6c8','lila'),(27,77,68,79,'#b0604a','camino'),(48,80,53,87,'#b0604a','camino'),
(43,81,47,86,'#6fb3c4','juegos'),(55,81,62,86,'#d8b25a','juegos')]
B=[ # id,rect,altura,cubierta,color
('pabellon',(28,26,41,42),6,'curva','#e8ecee'),('comedor',(10,38,25,43),3.2,'plana','#a9c4d6'),('cafeteria',(43,37,49,42),3,'plana','#6d7176'),
('aulario',(16,53,70,62),3.4,'abierta','#8d9092'),('primariaO',(27,62,33,75),3.2,'plana','#9a9c9a'),('primariaE',(40,62,46,75),3.2,'plana','#9a9c9a'),
('guarderia',(20,81,42,86),3,'teja','#c77f55'),('infantil',(64,81,78,86),3,'teja','#c77f55')]
oval=(69,33,5,7); octo=(80,32,5)
g=[['g']*N for _ in range(N)]
def R(a,c):
    x0,y0,x1,y1=a
    for y in range(y0,y1+1):
        for x in range(x0,x1+1): g[y][x]=c
def box(a,c): x0,y0,x1,y1=a; R((x0,y0,x1,y0),c);R((x0,y1,x1,y1),c);R((x0,y0,x0,y1),c);R((x1,y0,x1,y1),c)
R((0,0,95,95),'_'); R((6,6,89,89),'g'); R((0,45,95,50),'_')
for x0,y0,x1,y1,c,t in floors: R((x0,y0,x1,y1),'.')
fences=[(8,8,87,44),(8,51,87,87)]
for f in fences: box(f,'=')
gates=[('Verja de la calle, lado deportivo',(44,44,47,44)),('Verja de la calle, lado aulas',(72,51,75,51)),('Entrada principal',(48,87,53,87)),('Portón del auditorio',(87,33,87,36)),('Agujero de la valla',(8,27,8,30))]
for n,a in gates: R(a,'_')
for i,r,h,c,k in B: R(r,'.'); box(r,'#')
walls=[(17,58,69,58)]+[(x,54,x,57) for x in (25,34,45,54,63)]+[(28,69,32,69),(41,69,45,69)]
for w in walls: R(w,'#')
doors=[(20,58,21,58),(29,58,30,58),(39,58,40,58),(49,58,50,58),(58,58,59,58),(66,58,67,58),(39,53,40,53),(30,62,30,62),(43,62,43,62),(21,62,22,62),(36,62,37,62),(51,62,52,62),(65,62,66,62),(30,69,30,69),(43,69,43,69),(33,72,33,73),(40,72,40,73),(30,75,30,75),(43,75,43,75),
(34,42,36,42),(28,31,28,33),(41,30,41,32),(17,38,18,38),(25,40,25,41),(46,42,46,42),(43,39,43,40),(45,37,46,37),(30,81,31,81),(42,83,42,84),(70,81,71,81),(64,83,64,84)]
for d in doors: R(d,'D')
import math
for y in range(N):
    for x in range(N):
        cx,cy,a,b=oval; r=((x-cx)/a)**2+((y-cy)/b)**2
        if r<=1: g[y][x]='#' if any(((x+i-cx)/a)**2+((y+j-cy)/b)**2>1 for i,j in ((1,0),(-1,0),(0,1),(0,-1))) else '.'
        cx,cy,a=octo; q=lambda x,y:max(abs(x-cx),abs(y-cy),(abs(x-cx)+abs(y-cy))/1.42)
        if q(x,y)<=a: g[y][x]='#' if any(q(x+i,y+j)>a for i,j in ((1,0),(-1,0),(0,1),(0,-1))) else '.'
R((68,40,70,40),'D');R((69,26,69,26),'#');R((79,37,81,37),'D'); R((64,33,64,34),'D'); R((75,31,75,33),'D')
R((53,28,59,37),'~') # agua
trees=[(76,11),(80,13),(84,10),(78,18),(83,20),(75,22),(85,25),(12,25),(27,25),(50,41),(54,41),(58,42),(62,41),(66,43),(78,41),(83,41),(50,25),
(70,66),(73,68),(77,66),(81,68),(71,72),(75,74),(79,72),(84,73),(84,65),(12,56),(12,64),(11,72),(12,83),(17,84),(36,66),(37,72),(54,73),(49,74),(82,83),(84,78)]
for x,y in trees: 
    if g[y][x]!='g': print('arbol sobre',g[y][x],x,y)
    g[y][x]='t'
start=(39,56); shops={'lab':(21,55),'enf':(29,55),'dir':(49,55),'alm':(66,55)}
spawns=[(2,2),(48,2),(93,2),(2,47),(93,47),(2,93),(48,93),(93,93),(93,34)]
ok=lambda x,y:0<=x<N and 0<=y<N and g[y][x] in '_.gD'
d={start:0};q=deque([start])
while q:
    x,y=q.popleft()
    for i,j in ((1,0),(-1,0),(0,1),(0,-1)):
        p=(x+i,y+j)
        if p not in d and ok(*p): d[p]=d[(x,y)]+1;q.append(p)
aisl=[(x,y) for y in range(N) for x in range(N) if ok(x,y) and (x,y) not in d]
print('celdas libres',len(d),'aisladas',len(aisl),aisl[:12]); print('distancia aparición a conserjería',[d.get(s) for s in spawns])
tgt={'pabellon':(34,35),'comedor':(17,41),'residencia1':(69,33),'residencia2':(80,32),'infO':(30,83),'infE':(70,83),'primariaO':(30,73),'primariaE':(43,73),'cafe':(46,40),**shops}
print({k:d.get(v) for k,v in tgt.items()})
json.dump(dict(N=N,floors=floors,B=B,oval=oval,octo=octo,fences=fences,gates=gates,walls=walls,doors=doors,trees=trees,start=start,spawns=spawns,water=(53,28,59,37),rows=[''.join(r) for r in g]),open('layout.json','w',encoding='utf-8'))

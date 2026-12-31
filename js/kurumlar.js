// Çekim işi veren kurumlar ve okulların yeri (veri: OpenStreetMap katkıcıları, Overture Maps). Kurum adları yalnız yer göstermek içindir.
/* tur: ana (ana yollar), mahalle, okul (okul çevresi), ray (demiryolu boyu), yesil (park ve orman kenarı), tarih (Ulus, Kale, Hamamönü) */
export const KURUM = [
  { id: 'kgm', ad: 'Karayolları Genel Müdürlüğü', k: 'KGM', x: -541, z: 1084, tur: 'ana', renk: '#ff8a1f', kat: 1.2 },
  { id: 'meb', ad: 'Millî Eğitim Bakanlığı', k: 'MEB', x: 454, z: 922, tur: 'okul', renk: '#e5484d', kat: 1.1 },
  { id: 'cankaya', ad: 'Çankaya Belediyesi', k: 'ÇB', x: 687, z: 472, tur: 'mahalle', renk: '#4aa3df', kat: 1 },
  { id: 'abb', ad: 'Ankara Büyükşehir Belediyesi', k: 'ABB', x: -870, z: -1545, tur: 'ana', renk: '#3f8fd6', kat: 1.1 },
  { id: 'valilik', ad: 'Ankara Valiliği', k: 'VAL', x: 696, z: -72, tur: 'mahalle', renk: '#c9a24a', kat: 1.05 },
  { id: 'tcdd', ad: 'TCDD Genel Müdürlüğü', k: 'TCDD', x: -372, z: -1149, tur: 'ray', renk: '#35b0a7', kat: 1.15 },
  { id: 'aski', ad: 'ASKİ Genel Müdürlüğü', k: 'ASKİ', x: 71, z: -2136, tur: 'mahalle', renk: '#37b6e6', kat: 1 },
  { id: 'altindag', ad: 'Altındağ Belediyesi', k: 'AB', x: 632, z: -3257, tur: 'mahalle', renk: '#e0b030', kat: 1 },
  { id: 'kgm4', ad: 'Karayolları 4. Bölge Müdürlüğü', k: 'KGM', x: -1704, z: -3382, tur: 'ana', renk: '#ff8a1f', kat: 1.15 },
  { id: 'kultur', ad: 'Kültür Varlıkları ve Müzeler Genel Müdürlüğü', k: 'KVM', x: 255, z: -1735, tur: 'tarih', renk: '#b98ae0', kat: 1.15 },
  { id: 'hgm', ad: 'Harita Genel Müdürlüğü', k: 'HGM', x: 2916, z: -726, tur: 'mahalle', renk: '#7fc46a', kat: 1.1 },
  { id: 'mamak', ad: 'Mamak Belediyesi', k: 'MB', x: 2475, z: -1049, tur: 'mahalle', renk: '#f09a5a', kat: 1 },
  { id: 'tkgm', ad: 'Tapu ve Kadastro Genel Müdürlüğü', k: 'TKGM', x: -94, z: 1835, tur: 'mahalle', renk: '#d98c4a', kat: 1.05 },
  { id: 'uab', ad: 'Ulaştırma ve Altyapı Bakanlığı', k: 'UAB', x: -2054, z: 1081, tur: 'ana', renk: '#5f8df0', kat: 1.2 },
  { id: 'ogm', ad: 'Orman Genel Müdürlüğü', k: 'OGM', x: -3871, z: 1009, tur: 'yesil', renk: '#5fae4e', kat: 1.05 },
  { id: 'dsi', ad: 'Devlet Su İşleri Genel Müdürlüğü', k: 'DSİ', x: -5399, z: 1636, tur: 'mahalle', renk: '#2f9bd8', kat: 1.1 },
  { id: 'ptt', ad: 'PTT Çankaya', k: 'PTT', x: 683, z: 4797, tur: 'mahalle', renk: '#f2c230', kat: 1 },
  { id: 'aski2', ad: 'ASKİ Dikmen', k: 'ASKİ', x: -853, z: 5264, tur: 'mahalle', renk: '#37b6e6', kat: 1 },
];
// binası bu haritada olmayanlar: işi telefonla verir
export const TELEFON = [{ id: 'saglik', ad: 'Sağlık Bakanlığı', tur: 'mahalle', kat: .85 }, { id: 'ilbank', ad: 'İller Bankası', tur: 'mahalle', kat: .85 }, { id: 'kulturb', ad: 'Kültür ve Turizm Bakanlığı', tur: 'tarih', kat: .85 }, { id: 'csb', ad: 'Çevre, Şehircilik ve İklim Değişikliği Bakanlığı', tur: 'yesil', kat: .85 }, { id: 'yenimahalle', ad: 'Yenimahalle Belediyesi', tur: 'ana', kat: .85 }];
export const OKUL = [[-3863,3035],[-3750,2487],[-3836,3487],[-3003,-3924],[-2931,2280],[-2735,1884],[-2507,2230],[-2622,1757],[-2539,-158],[-2891,-3846],[-2733,-3654],[-2683,-1427],[-2611,-948],[-2560,-1099],[-2304,-993],[-2345,-1182],[-2459,-1260],[-2467,-2057],[-2062,-1934],[-2075,-291],[-2202,728],[-2212,485],[-2464,1507],[-2444,2880],[-6610,1578],[-7121,1616],[-149,5529],[212,5641],[680,5829],[553,5543],[425,4467],[-11,3758],[-52,4148],[-914,4257],[-956,5130],[-693,5200],[-672,5542],[-1853,3497],[-648,3286],[-453,818],[-1412,-59],[-1537,181],[-1757,430],[-1470,-709],[-1554,-3613],[-1194,-3743],[-532,-397],[-205,-587],[-204,-2786],[-105,-2953],[-184,-3235],[472,-2203],[515,-3465],[962,-3611],[1019,-1337],[787,-1222],[597,-1492],[529,-689],[653,-465],[667,-710],[1040,-1133],[1079,-979],[840,702],[184,-81],[129,620],[172,121],[-330,332],[-71,2967],[-160,2773],[-282,3078],[-110,3437],[593,2862],[630,2526],[1443,2236],[1383,2514],[1919,2752],[1978,759],[2379,1213],[2330,836],[2555,508],[2159,571],[1717,-162],[1584,992],[1153,1203],[1864,-895],[1751,-1161],[1706,-1774],[1494,-1351],[1426,-3023],[1869,-3594],[2234,-2321],[2453,-3153],[2707,-3005],[2342,-2607],[2287,-885],[2896,-312],[2765,-1050],[3416,-315],[3424,-573],[3423,-1334],[2899,-1647],[2903,-1886],[2896,-2038],[2802,-2587],[2854,-3041],[2802,-3299],[2930,-3745],[3330,-3982],[3158,-2958],[3136,-2609],[3730,-2478],[3719,-1558],[3709,-961],[3698,-1156],[3680,-546],[3747,1091],[3723,-147],[3196,663],[3279,91],[2866,249],[1165,3541],[1721,5243],[1850,5198],[1609,5478],[1249,5866],[1346,5999],[-8099,1398],[-5212,1632],[-5473,1162],[-6826,1436],[-2189,-1980],[-2485,-1851],[-2581,839],[-2820,734],[-3582,1591],[-4130,3115],[-2860,-3719],[-190,217],[-463,678],[1603,-74],[1959,3268],[-445,-3883],[1168,-1650],[2589,-3529],[3072,-3765]];

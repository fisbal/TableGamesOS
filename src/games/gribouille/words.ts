/**
 * The words to draw. One line each: English | French | difficulty (1-3) | Quick, Draw! category.
 * The first form is the one shown; the others are accepted as well. Every player reads, and may answer, in either language.
 * Category "=" means the same as the English word, "-" that robots have neither seen nor drawn it: they can only guess it from its letters.
 */
const LIST = `
airplane,plane,aeroplane|avion|1|=
alarm clock|réveil,réveille-matin,cadran|2|=
ambulance|ambulance|2|=
angel|ange|2|=
ant|fourmi|1|=
apple|pomme|1|=
arm|bras|1|=
asparagus|asperge|3|=
axe,ax|hache|2|=
backpack,schoolbag|sac à dos|2|=
banana|banane|1|=
bandage,plaster,band-aid|pansement,diachylon|2|=
barn|grange|3|=
baseball bat|bâton de baseball,batte de baseball,batte|2|=
basket|panier|2|=
basketball|ballon de basket,basket,basketball|2|=
bat|chauve-souris|2|=
bathtub,bath|baignoire,bain|2|=
beach|plage|2|=
bear|ours|2|=
beard|barbe|2|=
bed|lit|1|=
bee|abeille|2|=
belt|ceinture|2|=
bench|banc|2|=
bicycle,bike|vélo,bicyclette|1|=
binoculars|jumelles|3|=
bird|oiseau|1|=
birthday cake|gâteau de fête,gâteau d'anniversaire|2|=
blueberry|bleuet,myrtille|3|=
book|livre|1|=
boomerang|boomerang|3|=
bowtie|nœud papillon,boucle|2|=
bracelet|bracelet|2|=
brain|cerveau|3|=
bread|pain|2|=
bridge|pont|2|=
broccoli|brocoli|2|=
broom|balai|2|=
bucket|seau|2|=
bulldozer|bulldozer,bouteur|3|=
bus|autobus,bus|1|=
bush|buisson|3|=
butterfly|papillon|1|=
cactus|cactus|1|=
cake|gâteau|1|=
calculator|calculatrice|3|=
calendar|calendrier|3|=
camel|chameau|2|=
camera|appareil photo,caméra|2|=
campfire|feu de camp|2|=
candle|bougie,chandelle|1|=
cannon|canon|3|=
canoe|canot,canoë|2|=
car|voiture,auto,char|1|=
carrot|carotte|1|=
castle|château|2|=
cat|chat|1|=
cello|violoncelle|3|=
cell phone,cellphone,mobile phone,smartphone|cellulaire,portable,téléphone portable,cell|2|=
chair|chaise|1|=
chandelier|lustre|3|=
church|église|2|=
clarinet|clarinette|3|=
clock|horloge|1|=
cloud|nuage|1|=
coffee cup|tasse de café|2|=
compass|boussole,compas|3|=
computer|ordinateur,ordi|2|=
cookie,biscuit|biscuit,cookie|2|=
couch,sofa|divan,canapé,sofa|2|=
cow|vache|2|=
crab|crabe|2|=
crocodile,alligator|crocodile,alligator|2|=
crown|couronne|1|=
cruise ship|paquebot,bateau de croisière|3|=
cup|tasse|1|=
diamond|diamant|1|=
diving board|plongeoir|3|=
dog|chien|1|=
dolphin|dauphin|2|=
donut,doughnut|beigne,beignet,donut|1|=
door|porte|1|=
dragon|dragon|3|=
dresser|commode|3|=
drill|perceuse|3|=
drums,drum|batterie,tambour|3|=
duck|canard|2|=
dumbbell|haltère|2|=
ear|oreille|1|=
elbow|coude|3|=
elephant|éléphant|1|=
envelope|enveloppe|1|=
eraser,rubber|gomme à effacer,efface,gomme|3|=
eye|œil|1|=
eyeglasses,glasses|lunettes|1|=
face|visage|1|=
fan|ventilateur|3|=
feather|plume|2|=
fence|clôture,barrière|2|=
finger|doigt|2|=
fire hydrant|borne-fontaine,bouche d'incendie|3|=
fireplace|foyer,cheminée|3|=
fire truck,firetruck|camion de pompiers|2|firetruck
fish|poisson|1|=
flamingo|flamant rose,flamant|3|=
flashlight,torch|lampe de poche,lampe torche|2|=
flip flops,flip-flops|gougounes,tongs|3|=
floor lamp,lamp|lampadaire,lampe|2|=
flower|fleur|1|=
flying saucer,ufo|soucoupe volante,ovni|2|=
foot|pied|1|=
fork|fourchette|1|=
frog|grenouille|2|=
frying pan,pan|poêle|2|=
garden|jardin|3|=
giraffe|girafe|2|=
golf club|bâton de golf,club de golf|3|=
grapes,grape|raisins,raisin|1|=
grass|gazon,herbe,pelouse|2|=
guitar|guitare|2|=
hamburger,burger|hamburger,burger|1|=
hammer|marteau|1|=
hand|main|1|=
harp|harpe|3|=
hat|chapeau|1|=
headphones,earphones|casque d'écoute,écouteurs,casque|2|=
hedgehog|hérisson|2|=
helicopter|hélicoptère|2|=
helmet|casque|2|=
hockey puck,puck|rondelle,palet|3|=
hockey stick|bâton de hockey,crosse|2|=
horse|cheval|2|=
hospital|hôpital|2|=
hot air balloon,balloon|montgolfière|2|=
hot dog|hot-dog,hot dog|2|=
hourglass|sablier|2|=
house|maison|1|=
house plant,plant|plante|2|=
ice cream|crème glacée,glace,cornet|1|=
jacket,coat|manteau,veste|2|=
kangaroo|kangourou|3|=
key|clé,clef|1|=
keyboard|clavier|3|=
knee|genou|3|=
knife|couteau|1|=
ladder|échelle|1|=
lantern|lanterne|3|=
laptop|ordinateur portable,portable|2|=
leaf|feuille|1|=
leg|jambe|1|=
light bulb,bulb|ampoule|1|=
lighthouse|phare|3|=
lightning|éclair,foudre|1|=
lion|lion|2|=
lipstick|rouge à lèvres|2|=
lobster|homard|3|=
lollipop|sucette,suçon|1|=
mailbox,letterbox|boîte aux lettres|2|=
map|carte|3|=
matches,match|allumettes,allumette|3|=
megaphone|mégaphone,porte-voix|3|=
mermaid|sirène|2|=
microphone,mic|micro,microphone|2|=
microwave|micro-ondes|2|=
monkey|singe|2|=
moon|lune|1|=
mosquito|moustique,maringouin|3|=
motorbike,motorcycle|moto,motocyclette|3|=
mountain|montagne|1|=
mouse|souris|2|=
moustache,mustache|moustache|1|=
mouth|bouche|1|=
mushroom|champignon|1|=
nail|clou|2|=
necklace|collier|2|=
nose|nez|1|=
ocean,sea|océan,mer|3|=
octopus|pieuvre,poulpe|2|=
onion|oignon|3|=
oven|four|3|=
owl|hibou,chouette|2|=
paintbrush,brush|pinceau|2|=
paint can|pot de peinture|3|=
palm tree|palmier|1|=
panda|panda|2|=
pants,trousers|pantalon|1|=
paper clip|trombone|2|=
parachute|parachute|2|=
parrot|perroquet|3|=
passport|passeport|3|=
peanut|arachide,cacahuète,peanut|2|=
pear|poire|1|=
peas,pea|petits pois,pois|3|=
pencil|crayon|1|=
penguin|pingouin,manchot|2|=
piano|piano|2|=
pickup truck|camionnette,pick-up|3|=
picture frame,frame|cadre|2|=
pig|cochon|2|=
pillow|oreiller|2|=
pineapple|ananas|1|=
pizza|pizza|1|=
pliers|pince,pinces|3|=
police car|voiture de police,auto de police|2|=
pond|étang|3|=
pool,swimming pool|piscine|2|=
popsicle,ice lolly|popsicle,sucette glacée|2|=
postcard|carte postale|3|=
potato|patate,pomme de terre|3|=
purse,handbag|sac à main,sacoche|2|=
rabbit,bunny|lapin|1|=
raccoon|raton laveur|3|=
radio|radio|2|=
rain|pluie|1|=
rainbow|arc-en-ciel|1|=
rake|râteau|2|=
remote control,remote|télécommande,manette|3|=
rhinoceros,rhino|rhinocéros|3|=
river|rivière|2|=
roller coaster|montagnes russes|3|=
roller skates,rollerskates|patins à roulettes|3|rollerskates
sailboat|voilier|1|=
sandwich|sandwich|2|=
saw|scie|2|=
saxophone|saxophone|3|=
school bus|autobus scolaire,bus scolaire|2|=
scissors|ciseaux|1|=
scorpion|scorpion|3|=
screwdriver|tournevis|3|=
sea turtle,turtle|tortue de mer,tortue|2|=
seesaw,see saw,see-saw|bascule|3|see saw
shark|requin|2|=
sheep|mouton|2|=
shoe|soulier,chaussure|1|=
shorts|short,culotte courte|2|=
shovel|pelle|2|=
sink|évier,lavabo|3|=
skateboard|planche à roulettes,skateboard,skate|1|=
skull|crâne,tête de mort|2|=
skyscraper,tower|gratte-ciel|2|=
sleeping bag|sac de couchage|3|=
smiley face,smiley|bonhomme sourire,smiley|1|=
snail|escargot|1|=
snake|serpent|1|=
snorkel|tuba|3|=
snowflake|flocon de neige,flocon|1|=
snowman|bonhomme de neige|1|=
soccer ball,football,ball|ballon de soccer,ballon de foot,ballon|2|=
sock|bas,chaussette|1|=
speedboat,motorboat|bateau à moteur,hors-bord|3|=
spider|araignée|1|=
spoon|cuillère,cuiller|1|=
squirrel|écureuil|2|=
stairs,staircase|escalier|1|=
star|étoile|1|=
steak|steak,bifteck|3|=
stethoscope|stéthoscope|3|=
stop sign|panneau d'arrêt,arrêt,stop|1|=
stove,cooker|cuisinière|3|=
strawberry|fraise|1|=
streetlight,street lamp|réverbère,lampadaire|2|=
submarine|sous-marin|2|=
suitcase|valise|1|=
sun|soleil|1|=
swan|cygne|2|=
sweater,jumper|chandail,pull|2|=
swing set,swing|balançoire|2|=
sword|épée|1|=
table|table|1|=
teapot|théière|2|=
teddy bear,teddy|ourson,ours en peluche,nounours,toutou|2|teddy-bear
telephone,phone|téléphone|2|=
television,tv|télévision,télé,téléviseur|1|=
tennis racquet,tennis racket,racket|raquette de tennis,raquette|2|=
tent|tente|1|=
Eiffel Tower|tour Eiffel|1|The Eiffel Tower
Great Wall of China|muraille de Chine,grande muraille|3|The Great Wall of China
Mona Lisa|Joconde,Mona Lisa|3|The Mona Lisa
tiger|tigre|3|=
toaster|grille-pain,toaster|2|=
toe|orteil|3|=
toilet|toilette,toilettes|2|=
tooth|dent|1|=
toothbrush|brosse à dents|1|=
toothpaste|dentifrice|2|=
tornado|tornade|2|=
tractor|tracteur|2|=
traffic light,traffic lights|feu de circulation,feu rouge,feu tricolore|1|=
train|train|2|=
tree|arbre|1|=
trombone|trombone à coulisse,trombone|3|=
truck,lorry|camion|2|=
trumpet|trompette|3|=
T-shirt,tshirt,tee shirt|t-shirt,tee-shirt,tshirt|1|t-shirt
umbrella|parapluie|1|=
underwear,underpants,briefs|culotte,sous-vêtement,slip,bobettes|2|=
van|fourgonnette|3|=
vase|vase|2|=
violin|violon|3|=
washing machine,washer|laveuse,machine à laver,lave-linge|2|=
watermelon|melon d'eau,pastèque|2|=
waterslide,slide|glissade d'eau,toboggan|3|=
whale|baleine|2|=
wheel|roue|1|=
windmill|moulin à vent,moulin,éolienne|2|=
wine bottle,bottle|bouteille de vin,bouteille|1|=
wine glass|verre à vin,coupe de vin|1|=
wristwatch,watch|montre|2|=
zebra|zèbre|3|=
pancake|crêpe|2|-
maple syrup|sirop d'érable|3|-
maple leaf|feuille d'érable|2|-
snowshoes,snowshoe|raquettes,raquette|3|-
igloo|igloo,iglou|1|-
moose|orignal,élan|3|-
beaver|castor|3|-
fox|renard|2|-
wolf|loup|3|-
chicken,hen|poule|2|-
rooster|coq|2|-
egg|œuf|1|-
cheese|fromage|1|-
cherry,cherries|cerise,cerises|1|-
lemon|citron|2|-
orange|orange|2|-
corn|maïs,blé d'Inde|2|-
pumpkin|citrouille|2|-
tomato|tomate|2|-
fries,french fries,chips|frites|1|-
sushi|sushi|3|-
spaghetti|spaghetti,spaghettis,pâtes|2|-
popcorn|maïs soufflé,popcorn|2|-
chocolate|chocolat|2|-
soup|soupe|2|-
milk|lait|2|-
salt|sel|3|-
fridge,refrigerator|frigo,réfrigérateur|2|-
mirror|miroir|2|-
window|fenêtre|1|-
curtain,curtains|rideau,rideaux|2|-
bathroom|salle de bain,salle de bains|3|-
soap|savon|2|-
towel|serviette|3|-
comb|peigne|1|-
hairdresser|coiffeur,coiffeuse|3|-
glove|gant|1|-
mitten,mittens|mitaine,mitaines,moufle,moufles|2|-
scarf|foulard,écharpe|2|-
boot,boots|botte,bottes|1|-
dress|robe|1|-
skirt|jupe|2|-
ring|bague,anneau|2|-
ghost|fantôme|1|-
witch|sorcière|2|-
vampire|vampire|2|-
robot|robot|1|-
monster|monstre|2|-
unicorn|licorne|2|-
dinosaur|dinosaure|2|-
pirate|pirate|2|-
treasure|trésor|2|-
knight|chevalier|3|-
princess|princesse|2|-
king|roi|2|-
queen|reine|2|-
clown|clown|2|-
magician|magicien,magicienne|3|-
circus|cirque|3|-
rocket|fusée|1|-
astronaut|astronaute|2|-
planet|planète|2|-
Saturn|Saturne|2|-
alien|extraterrestre|2|-
satellite|satellite|3|-
telescope|télescope|3|-
volcano|volcan|1|-
island|île|2|-
desert|désert|3|-
forest|forêt|2|-
waterfall|chute d'eau,cascade,chute|3|-
snow|neige|2|-
wind|vent|3|-
wave|vague|2|-
fire|feu|1|-
Christmas tree|sapin de Noël,sapin,arbre de Noël|1|-
Santa Claus,Father Christmas|père Noël|2|-
gift,present|cadeau|1|-
reindeer|renne|3|-
sled,sleigh|traîneau,luge|3|-
Easter egg|œuf de Pâques|2|-
fireworks|feu d'artifice,feux d'artifice|2|-
party|fête|3|-
music|musique|2|-
dance|danse|3|-
kiss|bisou,baiser,bec|2|-
heart|cœur|1|-
baby|bébé|2|-
grandma,grandmother,granny|grand-maman,grand-mère,mamie|3|-
wedding|mariage|3|-
doctor|médecin,docteur,docteure|3|-
teacher|professeur,professeure,enseignant,enseignante,prof|3|-
firefighter,fireman|pompier,pompière|3|-
fisherman|pêcheur|3|-
school|école|3|-
library|bibliothèque|3|-
cinema,movie theater,movies|cinéma|3|-
restaurant|restaurant|3|-
farm|ferme|3|-
zoo|zoo|3|-
airport|aéroport|3|-
road|route,chemin|2|-
tunnel|tunnel|3|-
anchor|ancre|2|-
kite|cerf-volant|1|-
balloon|ballon,balloune,ballon de baudruche|1|-
yo-yo,yoyo|yo-yo,yoyo|2|-
puzzle,jigsaw|casse-tête,puzzle|2|-
dice,die|dé,dés|1|-
playing card,playing cards,card|carte à jouer,cartes à jouer,carte|2|-
chess|échecs|3|-
bowling|quilles,bowling|2|-
skiing,ski,skis|ski,skis|2|-
ice skate,skate,ice skates|patin à glace,patin,patins|2|-
swimming,swimmer|natation,nageur,nageuse|3|-
medal|médaille|1|-
trophy|trophée|2|-
magnet|aimant|2|-
battery|pile,batterie|2|-
glue|colle|3|-
ruler|règle|2|-
newspaper|journal|3|-
money|argent|2|-
piggy bank|tirelire|2|-
padlock,lock|cadenas|1|-
chain|chaîne|2|-
rope|corde|3|-
screw|vis|3|-
wheelbarrow|brouette|3|-
scarecrow|épouvantail|2|-
ladybug,ladybird|coccinelle|1|-
caterpillar|chenille|2|-
worm|ver de terre,ver|2|-
seahorse|hippocampe|3|-
starfish|étoile de mer|2|-
jellyfish|méduse|2|-
shell,seashell|coquillage|3|-
turkey|dinde|3|-
ostrich|autruche|3|-
koala|koala|3|-
goldfish|poisson rouge|2|-
bone|os|1|-
nest|nid|2|-
spider web,web,cobweb|toile d'araignée|1|-
shadow|ombre|3|-
dream|rêve|3|-
sleep|dormir,sommeil|3|-
headache|mal de tête|3|-
love|amour|3|-
peace|paix|3|-
time|temps|3|-
`;

export interface Word {
  en: string[];
  fr: string[];
  tier: 1 | 2 | 3;
  /** Quick, Draw! category: robots can draw it and recognise it */
  qd?: string;
}

export const WORDS: Word[] = LIST.trim()
  .split('\n')
  .map((l) => {
    const [en, fr, tier, qd] = l.split('|') as [string, string, string, string];
    const e = en.split(',');
    return { en: e, fr: fr.split(','), tier: Number(tier) as Word['tier'], qd: qd === '-' ? undefined : qd === '=' ? e[0] : qd };
  });

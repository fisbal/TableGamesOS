/** What the caller says after each number, 1 to 90: old sayings of loto evenings and our own, all fit for the whole family. */
const fr = `Tout seul dans son coin|Les deux inséparables|Jamais deux sans trois|Le trèfle porte-bonheur|Une main bien ouverte|Les pattes de l’abeille|Le chiffre de la chance|Le bonhomme de neige|Les neuf vies du chat|Les dix doigts
Les deux jambes|La douzaine d’œufs|Le porte-bonheur… ou pas|La Saint-Valentin|Les numéros d’un carton|Seize ans et toutes ses dents|Le plus bel âge|La majorité|Le presque vingt|Tout rond, vingt sur vingt
Le vingt-et-un gagnant|Les deux canards|Deux doigts, puis trois|Toute la journée|Joyeux Noël !|Tout l’alphabet|Trois fois neuf|Le mois de février|L’année bissextile|Trente, tout le monde descend
Le dernier jour de l’année|Toutes les dents|Dites trente-trois !|Trois et quatre se tiennent la main|La moitié de soixante-dix|Trois douzaines|Trente-sept, pas de fièvre|Trente-huit, au lit !|La dernière des trente|Ali Baba et ses voleurs
Quarante et des poussières|Un marathon !|Quarante-trois, à toi !|Les deux chaises|La mi-temps du match|Quarante-six, bonne pioche|Quarante-sept, à la fête|Quatre fois douze|Sept fois sept|La moitié du chemin
Le chant des cigales|Les semaines de l’année|Le jeu de cartes et un joker|Cinquante-quatre, à quatre pattes|Les deux gants|Cinquante-six, un délice|Les conserves de grand-mère|Cinquante-huit, tout de suite !|Encore une minute|Une minute, papillon !
Soixante et un petit rien|Soixante-deux, à la queue leu leu|Soixante-trois, on y croit|Les cases de l’échiquier|La retraite !|Les deux cerises|La route des vacances|Soixante-huit, sous les pavés|La tête en bas|Soixante et dix doigts
Soixante et onze, en bronze|Trois jours et trois nuits|Soixante-treize, à l’aise|Soixante-quatorze, on se repose|La tour Eiffel vous salue|Les trombones de la fanfare|Les deux béquilles|Les tours du vieux phono|Un an de moins que quatre-vingts|Le tour du monde
Neuf fois neuf|Quatre-vingt-deux, deux par deux|Quatre-vingt-trois, le soleil|Sept douzaines|Quatre-vingt-cinq, ça trinque|Les lunettes de grand-père|Presque les touches du piano|Les deux bonshommes de neige|La Révolution !|Le grand-père de tous`;
const en = `All on its own|Me and you|Good things come in three|The lucky clover|A big high five|The legs of a bee|Lucky seven|One snowman|The cat’s nine lives|All ten fingers
Legs eleven|A dozen eggs|Lucky for some|Valentine’s Day|A card full of numbers|Sweet sixteen|Dancing queen|All grown up|One more to twenty|One score, nice and round
Key of the door|Two little ducks|You and me by the sea|From dawn to dawn|Merry Christmas!|A to Z|Three times nine|The month of February|Leap year!|Halfway to sixty
The last day of the year|All your teeth|All the threes|Three and four, hand in hand|Halfway to seventy|Three dozen|More than eleven|Christmas cake|The famous steps|Open sesame, Ali Baba
Time for fun|A marathon!|Down on your knees|Two chairs side by side|Three quarters of an hour|Up to tricks|Four and seven, made in heaven|Four dozen|Seven times seven|Half a century
Tweak of the thumb|Weeks in a year|A deck and a joker|Clean the floor|All the fives|Pick up sticks|Grandma’s jam jars|Make them wait|One minute to go|A full minute
Baker’s bun|Turn the screw|Tickle me|The squares of a chessboard|Time to retire|Clickety-click|Off on holiday|Saving grace|Upside down|Three score and ten
Bang on the drum|Three days and three nights|Queen bee|Candy store|Strive and strive|The big parade|Two walking sticks|The old record player|One more time|Around the world
Stop and run|Straight on through|Time for tea|Seven dozen|Staying alive|Grandpa’s glasses|One key short of a piano|Two snowmen|Nearly there|Top of the shop`;
const list = (s: string) => Object.fromEntries(s.split(/[|\n]/).map((x, i) => ['call.' + (i + 1), x.trim()]));
export const calls = { fr: list(fr), en: list(en) };

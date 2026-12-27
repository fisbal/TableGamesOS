# The painted heads in three dimensions

Martin (2026-12-26) found that flat painted heads "do not act normal" on moving bodies. So each portrait now has a real 3D head: it turns, nods and has a side and a back,
and seen from the front it is still exactly the painting he chose. He approved the tool on a decision card.

1. `shape.py 12 1 <ids>`: the shape, made from our own cut-out portrait with [TripoSG](https://github.com/VAST-AI-Research/TripoSG) (code and weights MIT), on the processor, 2 to 4 minutes a head.
   Run it in a work folder that holds `TripoSG/` (the code) and `sg/` (the weights of `VAST-AI/TripoSG`). We do not use its optional parts with other licences (`diso`, RMBG).
   Writes `out/<id>.npz`; ours are kept in the project folder `avatars/heads3d`.
2. `fit.py <ids>`: finds the turn and size that lay the shape exactly on the portrait. Writes `fit/<id>.json`.
3. `bake.py <ids>`: fills the shape into a solid, cuts the clothes and the old neck away under the jaw and grows a clean neck out of the head, all one skin (Martin refused a separate neck: gaps showed
   when the head leaned). Long hair is drawn straight down from where the clothes begin. Then the colours: the painting in front, skin and hair flowing on to the sides and the back with one clean line
   between them, without the light round the edge of the portrait; glasses (`FRAME`) have a colour of their own, Maya's rings (`RING`) are real rings added at the end,
   and spots of a portrait that look wrong from the side are painted over (`WIPE`). Where the portrait ends, the colours beside it take its tone, so there is no seam. 11000 triangles; the colours are
   not on the corners of the triangles (that gave torn edges) but in a picture wound round the head, `<id>.webp` (512 x 512, and under it how much of the portrait to use).
   Needs `pip install xatlas`.
   Writes `src/client/three/body/heads/<id>.bin` and the neck in `heads.json`. `F` holds the measures of each face (chin, neck, width) for a new person.
   In the app the foot of the neck stays with the body and the rest follows the head (`back` in `head.ts`), so the neck bends inside the collar.

After a change, look at everybody on the demo server: `/body.html?w=260&h=300&zoom=2.8&y=1.45&yaw=0.8` (also 0, -0.8, 1.55 and 3.14), and in every dance.

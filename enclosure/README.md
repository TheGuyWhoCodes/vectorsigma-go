# Smart display enclosure

A 3D-printed body that turns a Pixelbook Go into a countertop smart display. It keeps the screen, motherboard, speakers, port boards and Wi-Fi antennas. The keyboard, trackpad and battery are left out.

![Front and back of the finished display](images/overview.png)

> **Status: untested prototype. Don't print the full set yet.**
> Nobody has built this. Google doesn't publish the sizes of the Pixelbook's internal parts, so several dimensions here are guesses. Do every step in [Before you print](#1-before-you-print) first, and expect to change the model.
>
> Known gaps:
> - The parts are designed in ordinary PETG, which can burn, around an always-on board. Consider a flame-rated (V-0) PETG.
> - Heat hasn't been simulated or measured.
> - It isn't waterproof, and the drip protection hasn't been tested.
> - There's no microphone opening.
> - It weighs about 3.8 kg, so a pulled cord could bring it off the counter.
>
> Have someone qualified check the design before you use it.

## Contents

1. [Before you print](#1-before-you-print)
2. [Print](#2-print)
3. [Buy](#3-buy)
4. [Make the plate and cloth](#4-make-the-plate-and-cloth)
5. [Assemble](#5-assemble)
6. [First start](#6-first-start)

## 1. Before you print

1. **Check the battery.** Run it down to about 20%, shut down and unplug. If the case bulges or won't sit flat, stop and take it to a repair shop.
2. **Open the laptop and unplug the battery.** Peel off the two rubber strips and undo ten T5 screws. Lift the bottom plate only a little, because the battery is glued to it and still plugged in. Undo the small screw on the battery's clasp and pull its plug. Never pry at, bend or pierce the battery.
3. **Set the battery aside.** Leave it glued to the bottom plate, tape over its plug, and take the whole plate to a battery recycling point soon.
4. **Test the laptop without it.** Plug in the charger, start it and sign in. Shut down, unplug it, then unplug the keyboard and trackpad. Plug the charger back in. It has to start by itself and work by touch. Nobody has confirmed that it will. **If it doesn't, stop here.**
5. **Lift out the parts you keep.** Unplug the charger. Photograph every cable, and measure how far each part sits from the laptop's left edge. Take out the motherboard, both speakers, both USB-C boards, the headphone jack's board and the Wi-Fi antennas with their leads. Then take off the screen in one piece, without opening it. Its ribbon cable is fragile, so never fold or pull it.
6. **Measure everything against the model:**

| Measure | This model assumes | If it's different |
|---|---|---|
| Ribbon cable free outside the screen | About 40 mm needed | Stop, the model needs changing |
| Where the ribbon leaves the screen | 58 mm right of center, seen from behind, with an opening 46 mm wide | Stop, the model needs changing |
| Port cables, port board to motherboard | About 95 to 115 mm needed | If shorter, stop, the model needs changing |
| Screen (lid) thickness | 5 mm | Change the model |
| Motherboard | 185 × 68 mm | Change the model |
| Port boards, and how far and how high each port sits | Guessed | Change the port housings |
| Which end has the headphone jack | Right, seen from behind | Swap the two housings in the model |
| Which side the processor is on | The side away from the sockets | The thermal pad has to move |
| Speakers and antennas | Guessed | Change the model |

Also check that the hinges and the ribbon cable clear the two hooks that hold the screen.

## 2. Print

The STLs are in [`stl/`](stl), in millimeters, and already turned the way they should print. Every part fits a 256 mm bed, such as a Bambu Lab P1S. STLs don't carry print settings, so set these yourself. The walls and infill matter for strength.

| File | Print | Walls | Infill | Notes |
|---|---|---|---|---|
| `crown-and-cradle.stl` | 1 | 9 | 45% | Nearly fills the bed, so it gets its own plate |
| `base-floor.stl` | 1 | 3 | 25% | |
| `base-drum.stl` | 1 | 3 | 25% | |
| `rear-cover.stl` | 1 | 4 | 20% | Stands on one end. Add a brim, and supports under its two openings only |
| `front-cover.stl` | 1 | 4 | 20% | |
| `port-housing-usb-c.stl` | 1 | 8 | 100% | Stands on its ports' face for strength, so don't turn it |
| `port-housing-usb-c-and-jack.stl` | 1 | 8 | 100% | Same |
| `port-housing-roof.stl` | 2 | 4 | 40% | |

- **Material:** PETG, dried first. It takes about 1,083 g plus supports, so more than one 1 kg spool.
- **Supports:** only the rear cover needs them.
- **Afterward:** clear any strings from the slits and slots.

## 3. Buy

**Hardware**

| Item | Quantity |
|---|---|
| Mild steel flat bar, 50 × 8 mm, cut to 160 mm | 4 |
| Aluminum flat bar, 75 × 3 mm, at least 250 mm long | 1 |
| M4 × 45 socket head screw (ISO 4762) | 4 |
| M4 heat-set insert, 6 mm long, for a 5.6 mm hole | 4 |
| M3 × 8 socket head screw (ISO 4762) | 6 |
| M3 × 10 countersunk screw (ISO 10642) | 2 |
| M3 × 30 countersunk screw (ISO 10642) | 4 |
| M3 heat-set insert, 5.7 mm long, for a 4 mm hole | 12 |
| M2.5 × 5 mm nylon standoff with screws | 4 |
| Self-adhesive rubber foot, 12 mm across, 4 mm tall | 4 |

In inch sizes, 2 × 5/16 in steel and 3 × 1/8 in aluminum also fit. Pack any gap round the steel with foam tape.

**Tape, pads and cloth**

| Item | Quantity |
|---|---|
| Acrylic foam mounting tape (3M VHB or similar), 19 mm wide, 1.1 mm thick | 4 strips, 76 mm each |
| Closed-cell EPDM foam strip, 1.5 mm thick, 4 mm wide | 180 mm |
| Soft silicone thermal pad, electrically insulating, 4 mm thick, 3 W/m·K or more | 1, cut to 26 × 18 mm |
| Double-sided foam tape, 1 mm thick, about 10 mm wide | Short roll |
| Soft closed-cell foam tape, 2 mm thick | Short roll |
| Polyimide (Kapton) tape | Short roll |
| Thin double-sided fabric tape, 6 mm wide | About 3 m |
| Stretch speaker cloth, sage green | 900 × 100 mm |
| Strong polyester thread and a needle | 1 |

**Power:** the laptop's original charger, or a 45 W USB-C charger that is UL or ETL listed. A plug body up to 12 mm wide should fit beside the headphone plug.

**Tools:** Torx T2, T3 and T5 bits, plastic opening tool, tweezers, calipers, ruler, soldering iron with an insert tip, hacksaw, vise, file, scissors, 2, 2.5 and 3 mm hex keys, small screwdriver, center punch, drill with 2.7 and 3.4 mm bits.

## 4. Make the plate and cloth

**Aluminum plate.** It carries the motherboard and spreads its heat.

1. Mark and saw the 75 × 3 mm bar to 204 mm long.
2. File off every burr, so it can't cut a cable. It should slide in between the two cheeks behind the cradle.
3. Mark four corner holes, each 97.6 mm left or right of the plate's middle. The upper pair sits 28 mm above the middle of its height, and the lower pair 7 mm below it. Punch them, then drill 3.4 mm with the plate clamped on scrap wood.
4. Lay the real motherboard on the plate, placed sideways just as it sat in the laptop, so its socket lines up with the ribbon. Mark through its own screw holes. Take the board away and drill 2.7 mm.
5. Take off the burrs and wipe away every metal chip.

**Cloth.**

1. Cut a strip 724 × 62 mm, with the stretchy way along the strip.
2. Wrap it inside out round the drum, with the seam at the middle of the back. Pull it snug and pin it.
3. Slide it off and backstitch along the pins. Trim the spare to about 5 mm and turn it right side out.

## 5. Assemble

**Prepare the printed parts**

1. **Crown inserts.** With the crown right side up, melt six M3 inserts into its top at the back and four into the rails behind the cradle. Turn it over, rest its two ends on equal stacks of books with the cradle hanging between, and melt in the four M4 inserts. Keep them flush and straight. Mind the hot tip.
2. **Front cover inserts.** Turn the cover upside down on a folded towel and melt in two M3 inserts, one on each side of the middle.
3. **Seal.** Stick the EPDM strip along the inside of the front cover's top lip, with no gap in the middle.
4. **Feet.** Turn the floor over, wipe it clean and press on the four rubber feet.

**Port housings**

5. **Seat the port boards.** Put 1 mm foam tape under each board. Tilt its port into the opening first, then lower the back edge behind the stop, so a plug pushes on the stop and not the tape. Pack any gap. Plug in each board's own cable and lead it out of the open end.
6. **Slide on the roofs.** Stick soft foam tape under the thick bar, clear of any parts on the boards. Slide each roof on from the open end, so its tongue goes into the slot behind the ports. Hold it with tape for now. Try a plug in each port. Nothing should shift.

**Base**

7. **Steel.** File off sharp edges and stack the four bars two by two on the floor, with thin fabric tape between them, not foam. They keep the screen from tipping back, so don't leave any out.
8. **Speakers.** Slot them in with the cones to the front, packed with soft foam tape so they can't buzz.
9. **Drum.** Stretch the cloth over the drum, seam at the middle of the back. Fold 10 mm over each rim onto thin tape inside, and snip it where it meets the four columns. Lower the drum onto the floor, seam at the back, without pinching a cable.

**Motherboard plate**

10. **Standoffs.** Cover the plate's front with Kapton tape, except where the processor's pad goes. Screw a standoff at each of the board's holes.
11. **Board.** Cover the empty battery socket with Kapton tape, since it may be live. Lay the thermal pad where the processor will sit. Set the board down with its sockets facing you and fasten it lightly. The pad should touch both, and the board should stay flat.

**Screen and crown**

12. **Screen.** Clean the screen's back and the cradle with alcohol. Stick the four strips of mounting tape to the cradle. Lead the ribbon cable through the pointed opening, over its rounded edge. Rest the screen's bottom edge in the hooks, tip it back and press for 30 seconds.
13. **Front cover.** Hang the front of the crown over the table's edge, with a helper holding the screen. Press the cover's lip against the glass, so the foam is squeezed all along. Drive two M3 × 8 screws up from underneath, just snug.
14. **Antennas.** Stick them under the crown with thin foam tape, one toward each back corner, clear of the steel. Lead their wires to the opening behind the cradle.
15. **Close the base.** Lower the crown onto the drum, bringing the speaker and antenna cables up through the opening behind the cradle. Lay it on its back on a folded towel, with a rolled towel under the screen's top. Start all four M4 screws by hand from underneath, then tighten each a little at a time until snug.

**Connect and close**

![Behind the cradle with the rear cover off](images/rear-cover-off.png)

16. **Plug in.** Check that the charger is unplugged. Lay the board's plate on a folded cloth right behind the cradle, sockets up, with its lower edge to the screen. Plug in the ribbon first and close its clasp. It should lie flat, with no pull and no twist. Then plug in the speakers, the antennas and the two port housings.
17. **Swing the board up.** Keep its lower edge close to the screen as you tip it up, so the ribbon makes one soft bend and isn't creased. Lead the port cables out below the plate, one at each end. Drive four M3 × 8 screws into the rails, just snug.
18. **Port housings.** Set each behind its end of the board, ports to the back, and slide it toward the screen until it hooks under. Take off the tape. Drive two M3 × 30 screws down through each roof with a 2 mm hex key, just snug.
19. **Rear cover.** Lower it from behind and above, so the port housings come through its openings and its top edge goes under the small ridge. Add two M3 × 10 screws at its foot, just snug.

## 6. First start

1. **Water test, before you plug it in.** Wipe a damp cloth down the screen. Drip a teaspoon of water along its lower edge, and another down the back above the rear cover and the ports. Take off the rear cover. The board, its sockets and the ports should be dry. Dry everything before you go on.
2. **Route the cord.** Leave the charger unplugged from the wall and push its cord into either USB-C port. Set the display well back, and clip the cord to the wall or the back of the counter, with no loop over an edge. A straight tug should pull the plug out, but a sideways one may not.
3. **Heat test.** Plug the charger into the wall and keep the slots at the back clear. Stay with it for the first hour while it plays video, then feel the rear cover. If it's too hot to rest your hand on, or it smells, unplug it. Check again after about 6 hours, and don't leave it on alone before then.
4. **Where to put it.** Keep it away from the stove and the sink, and off the edge of the counter.

## Simulated checks

These are estimates from a computer model, not tests of a real print. A poor print could break at lower loads.

| Check | Load | Strength compared with the load (target 2.5×) |
|---|---|---|
| Knock on the screen | About 8 kg | 2.58× |
| Tug on a plug | 6 kg straight, 2 kg sideways | 3.72× |
| Lift on a plug | 3 kg upward | 2.53× |

It falls backward at a push of about 1.5 kg on the screen's top edge.

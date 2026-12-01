	'
	' SMS Game Designer - engine kernel: terrain, read from ROM
	' engine/terrain_rom.bas    (engine version 1)
	'
	' The same two procedures as terrain.bas, for the machines that cannot
	' afford its RAM shadow. A room's collision layer is 768 bytes, and the
	' SG-1000 and the ColecoVision have about 800 bytes of RAM for the whole
	' game - the entity pool alone takes a third of it.
	'
	' Nothing writes to the collision layer while a room runs, so it never
	' needed to be in RAM to begin with: this reads the room's attribute
	' table where it already is, in the cartridge, through a pointer. The
	' cost per lookup is the same.
	'
	' Terrain lookup: k_px, k_py in (pixels), k_cell out (ATTR_* bits).
	'
k_cell_at: PROCEDURE
	IF k_py > MAP_MAXY THEN
		k_cell = 0
		RETURN
	END IF
	#k_ci = (k_py / 8) * 32 + (k_px / 8)
	k_cell = PEEK(#map_p + #k_ci)
	END

	'
	' "Load" the current room's collision layer: remember where it is.
	' #k_p points at the packed per-cell attribute bytes.
	'
k_load_map: PROCEDURE
	#map_p = #k_p
	END

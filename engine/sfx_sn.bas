	'
	' Sound effects.
	'
	' A sound effect is a short envelope played on one PSG channel, one step
	' per frame, from a flat ROM table. That is deliberately the cheapest
	' thing that still sounds like something: a shot, a pickup and an
	' explosion are what a beginner actually needs, and none of them is worth
	' a driver with its own timebase to get wrong.
	'
	' This is the SN76489 player, for the Master System, the SG-1000 and
	' the ColecoVision. sfx_ay.bas is the same thing for the MSX's
	' AY-3-8910; the generator includes whichever the target has, and both
	' read the same table.
	'
	' Channel 2 carries tones and channel 3 carries noise, which leaves
	' channels 0 and 1 free for CVBasic's own music player. Effects therefore
	' never silence the music, which is the usual failing of a home-made
	' sound layer.
	'
	' sfx_id is the effect's index; sfx_t counts steps. sfx_t = 255 means
	' idle. Each step is three bytes: frequency low, frequency high, and a
	' volume byte whose top bit selects the noise channel.
	'
k_sfx:	PROCEDURE
	IF sfx_t = 255 THEN RETURN
	' A running pointer rather than "offset + step * 3". CVBasic compiles a
	' multiply by a non-power of two into a call to its 16-bit multiply
	' routine, and one of those in a procedure that runs every frame is
	' exactly the thing the whole engine is careful to avoid.
	' The offsets are 16-bit: five built-in effects fit in a byte, but a
	' project's own effects are added after them and soon do not.
	IF sfx_t = 0 THEN #sfx_p = VARPTR sfx_data(0) + #sfx_ofs(sfx_id)
	k_t = PEEK(#sfx_p + 2)
	IF k_t = 255 THEN
		SOUND 2,0,0
		SOUND 3,0,0
		sfx_t = 255
		RETURN
	END IF
	k_x = PEEK(#sfx_p)
	k_y = PEEK(#sfx_p + 1)
	IF k_t AND 128 THEN
		SOUND 3,k_x,k_t AND 15
	ELSE
		SOUND 2,k_x + k_y * 256,k_t AND 15
	END IF
	#sfx_p = #sfx_p + 3
	sfx_t = 1
	END

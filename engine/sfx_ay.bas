	'
	' Sound effects, on the AY-3-8910 (MSX).
	'
	' The same player as sfx_sn.bas, reading the same table - one step per
	' frame, three bytes a step: divider low, divider high, and a volume
	' byte whose top bit selects noise. The table needs no translation: the
	' AY divides the same 3.58 MHz clock by the same amount, so a divider
	' that is right for the SN76489 is right here.
	'
	' What differs is the chip. CVBasic's music player in PLAY SIMPLE NO
	' DRUMS mode writes channels A and B and leaves channel C, the noise
	' generator and the mixer alone, so effects live on channel C. The AY
	' has no separate noise channel: noise is mixed into a tone channel, so
	' a noise step flips channel C from tone to noise in the mixer and a
	' tone step flips it back.
	'
	' The mixer values keep bits 7-6 at %10, as the MSX requires: those
	' bits set the direction of the PSG's I/O ports, and getting them wrong
	' can damage a real machine. $b8 is CVBasic's own default (tones on,
	' noise off); $9c is the same with channel C switched to noise.
	'
k_sfx:	PROCEDURE
	IF sfx_t = 255 THEN RETURN
	IF sfx_t = 0 THEN #sfx_p = VARPTR sfx_data(0) + #sfx_ofs(sfx_id)
	k_t = PEEK(#sfx_p + 2)
	IF k_t = 255 THEN
		SOUND 7,0,0
		SOUND 9,0,$b8
		sfx_t = 255
		RETURN
	END IF
	k_x = PEEK(#sfx_p)
	k_y = PEEK(#sfx_p + 1)
	IF k_t AND 128 THEN
		' The table holds an SN76489 noise control, 4 to 6. The AY takes
		' a five-bit period instead; these three are about the same pitch.
		SOUND 9,(k_x - 3) * 8 - 1,$9c
		SOUND 7,0,k_t AND 15
	ELSE
		SOUND 9,0,$b8
		SOUND 7,k_x + k_y * 256,k_t AND 15
	END IF
	#sfx_p = #sfx_p + 3
	sfx_t = 1
	END

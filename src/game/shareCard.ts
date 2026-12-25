export interface ShareCardParams {
  playerName: string;
  modeLabel: string;
  arenaLabel: string;
  kills: number;
  deaths: number;
  score: number;
  won: boolean;
  inviteUrl: string;
}

export async function renderVictoryShareCard(params: ShareCardParams): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const width = 800;
  const height = 420;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Dark esports gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#020617');
  bg.addColorStop(0.55, '#0f172a');
  bg.addColorStop(1, '#083344');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle accent border frame
  ctx.strokeStyle = params.won ? 'rgba(250, 204, 21, 0.7)' : 'rgba(34, 211, 238, 0.6)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, width - 36, height - 36);

  // Diagonal light streak
  ctx.fillStyle = 'rgba(34, 211, 238, 0.06)';
  ctx.beginPath();
  ctx.moveTo(460, 0);
  ctx.lineTo(660, 0);
  ctx.lineTo(440, height);
  ctx.lineTo(240, height);
  ctx.closePath();
  ctx.fill();

  // Brand title
  ctx.fillStyle = '#22d3ee';
  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('KART LEGENDS', 48, 66);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${params.modeLabel.toUpperCase()}  •  ${params.arenaLabel.toUpperCase()}`, 48, 94);

  // Result heading
  ctx.fillStyle = params.won ? '#facc15' : '#f8fafc';
  ctx.font = '900 44px system-ui, -apple-system, sans-serif';
  ctx.fillText(params.won ? 'VICTORY' : 'MATCH COMPLETE', 48, 158);

  // Player name
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(params.playerName.slice(0, 16).toUpperCase(), 48, 198);

  // 3 KPI tiles (KOs, Deaths, Score)
  const tiles = [
    { label: 'KOs', value: String(params.kills), color: '#38bdf8' },
    { label: 'DEATHS', value: String(params.deaths), color: '#fb7185' },
    { label: 'SCORE', value: params.score.toLocaleString(), color: '#facc15' },
  ];
  tiles.forEach((tile, idx) => {
    const x = 48 + idx * 236;
    const y = 230;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x, y, 212, 98);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 212, 98);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '800 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(tile.label, x + 20, y + 32);

    ctx.fillStyle = tile.color;
    ctx.font = '900 36px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(tile.value, x + 20, y + 76);
  });

  // Footer invite URL
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`PLAY NOW: ${params.inviteUrl}`, 48, 376);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function shareVictoryCard(
  params: ShareCardParams
): Promise<'shared' | 'downloaded'> {
  const blob = await renderVictoryShareCard(params);
  const text = `${params.playerName} scored ${params.score.toLocaleString()} PTS (${params.kills} KOs) in Kart Legends! Play: ${params.inviteUrl}`;

  if (blob && typeof navigator !== 'undefined') {
    const file = new File([blob], 'kart-legends-result.png', { type: 'image/png' });
    if (
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] }) &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: 'Kart Legends — Match Result',
          text,
          files: [file],
        });
        return 'shared';
      } catch {
        // User cancelled or share failed; fall through to download + copy
      }
    }
  }

  // Fallback: download PNG + copy link
  if (blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kart-legends-result.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  try {
    await navigator.clipboard?.writeText(params.inviteUrl);
  } catch {
    // Ignore clipboard error
  }
  return 'downloaded';
}

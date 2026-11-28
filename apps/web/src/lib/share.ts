/** Partage WhatsApp : image du classement / tableau / programme, ou simple lien. */

export async function shareElementAsImage(el: HTMLElement, filename: string, text: string): Promise<'shared' | 'downloaded'> {
  const { toBlob } = await import('html-to-image');
  const bg = getComputedStyle(document.body).backgroundColor;
  const blob = await toBlob(el, { pixelRatio: 2, backgroundColor: bg, cacheBust: true });
  if (!blob) throw new Error('Image impossible à générer');
  const file = new File([blob], `${filename}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

export function shareLinkWhatsApp(text: string, url: string) {
  if (navigator.share) {
    navigator.share({ text, url }).catch(() => {});
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
}

/** Lien d'invitation à envoyer aux joueurs : ouvre l'app sur la connexion. */
export function inviteText(competitionName: string): string {
  return `Tu es inscrit à « ${competitionName} » ! Ouvre l'app et entre ton numéro pour voir ton calendrier :`;
}

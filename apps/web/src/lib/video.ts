// Which linked videos can play inside FRAME.
export const isFile = (url: string) =>
  /\.(webm|mp4|ogv)$/i.test(new URL(url).pathname);
export const youtubeId = (url: string) => {
  const { hostname, searchParams } = new URL(url);
  const id = searchParams.get('v');
  return /^(www\.)?youtube\.com$/.test(hostname) && /^[\w-]{11}$/.test(id ?? '')
    ? id
    : null;
};
// YouTube keeps its stills at 320 pixels wide too, which is plenty for a list.
export const smallPicture = (url: string | null) =>
  url?.replace(
    /^(https:\/\/i\.ytimg\.com\/vi\/[\w-]{11})\/maxres(default|[123])\.jpg$/,
    '$1/mq$2.jpg',
  );
// Three moments YouTube picks from a video, as pictures.
export const trailerFrames = (url: string | null) => {
  const id = url && youtubeId(url);
  return id
    ? [1, 2, 3].map((n) => `https://i.ytimg.com/vi/${id}/maxres${n}.jpg`)
    : [];
};

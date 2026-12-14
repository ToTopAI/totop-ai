import { imageSize } from 'image-size'

// Only format-independent numeric metadata may be surfaced by CLI and MCP.
export class CoverError extends Error {
  constructor(width, height) {
    super('developer_cover_invalid')
    this.hint = (width && height ? 'Current cover: '+width+'x'+height+'. ' : 'Cannot read cover. ')+
      'Use a 16:9 landscape PNG/JPEG/WebP (±1%, minimum 1280x720, recommended 1920x1080, up to 10 MiB, 8192 per side and 25 MP). Keep titles and faces 5% inside each edge.'
  }
}
export function inspectCover(data) {
  let info
  try { info = imageSize(data) } catch { throw new CoverError() }
  const {width, height} = info
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) throw new CoverError()
  const [w,h] = info.orientation >= 5 && info.orientation <= 8 ? [height,width] : [width,height]
  if(w<1280 || h<720 || w>8192 || h>8192 || w*h>25_000_000 || Math.abs(w*9-h*16)*100>h*16)
    throw new CoverError(w,h)
  return {width:w,height:h}
}

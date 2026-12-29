// 把照片（手稿、实物照片）整理为适合放进 Git 仓库的网页图片：
// 按拍摄方向摆正，长边不超过 max 像素，转为 JPEG；不保留 EXIF 等元数据（其中可能有拍摄地点）。
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { msg } from './lang.mjs'

export async function prepareImage(src, dest, { max = 2000, quality = 82 } = {}) {
  if (!fs.existsSync(src)) throw new Error(msg(`找不到文件：${src}`, `File not found: ${src}`))
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const info = await sharp(src)
    .rotate()
    .resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality, mozjpeg: true })
    .toFile(dest)
  return { width: info.width, height: info.height, bytes: info.size }
}

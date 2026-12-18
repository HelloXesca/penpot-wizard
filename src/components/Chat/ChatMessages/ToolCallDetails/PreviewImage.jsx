import { useState } from 'react'
import { useStore } from '@nanostores/react'
import { PhotoIcon } from '@heroicons/react/24/outline'
import { $previewImages } from '@/stores/previewImagesStore'
import styles from '../ChatMessages.module.css'

/**
 * The image a render-preview call sent to the agent (SRS-5 FR-6), shown under the tool row.
 * Images are kept in memory only; after a reload a short note replaces them.
 */
function PreviewImage({ toolCallId }) {
  const images = useStore($previewImages)
  const [enlarged, setEnlarged] = useState(false)
  const image = toolCallId ? images[toolCallId] : null

  if (!image) {
    return (
      <div className={styles.previewMissing}>
        <PhotoIcon className={styles.sectionIcon} aria-hidden />
        Preview image not kept after reload.
      </div>
    )
  }

  const label = `Preview of "${image.name}" sent to the agent`
  return (
    <figure className={styles.previewFigure}>
      <button
        type="button"
        className={styles.previewButton}
        onClick={() => setEnlarged((v) => !v)}
        aria-pressed={enlarged}
        title={enlarged ? 'Show smaller' : 'Show full size'}
      >
        <img
          src={image.url}
          alt={label}
          className={`${styles.previewImage} ${enlarged ? styles.previewImageEnlarged : ''}`}
        />
      </button>
      <figcaption className={styles.previewCaption}>
        <PhotoIcon className={styles.sectionIcon} aria-hidden />
        What the agent saw: {image.name} · {image.width}×{image.height} px
      </figcaption>
    </figure>
  )
}

export default PreviewImage

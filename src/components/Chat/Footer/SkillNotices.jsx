import { useStore } from '@nanostores/react'
import { $skillOn, $fileSkillApprovals, $skillTurnNotice } from '@/stores/skillsStore'
import { $fileSkills, $reviewNoticeDismissed, dismissReviewNotice, requestSkillsTab } from '@/stores/fileSkillsStore'
import { unusableReason } from '@/skills/resolve'
import styles from './Footer.module.css'

/**
 * SRS-8 FR-5.4 and FR-7.1 notices above the message box: file skills this user hasn't reviewed
 * (once per file per session), and a turn that used an older read of the file's skills.
 */
export default function SkillNotices() {
  const fileState = useStore($fileSkills)
  const on = useStore($skillOn)
  const allApprovals = useStore($fileSkillApprovals)
  const dismissed = useStore($reviewNoticeDismissed)
  const turnNotice = useStore($skillTurnNotice)

  const approvals = (fileState.fileId && allApprovals[fileState.fileId]) || {}
  const toReview = fileState.skills.filter((s) => unusableReason(s, { on, approvals }) === 'needs-review').length
  const showReview = toReview > 0 && fileState.fileId && !dismissed.includes(fileState.fileId)

  if (!showReview && !turnNotice) return null
  return (
    <div className={styles.skillNotices}>
      {showReview && (
        <div className={styles.skillNotice} role="status">
          <span>
            This file has {toReview} {toReview === 1 ? 'skill' : 'skills'} you haven&apos;t reviewed.
          </span>
          <button
            type="button"
            className={styles.noticeButton}
            onClick={() => {
              dismissReviewNotice(fileState.fileId)
              requestSkillsTab()
            }}
          >
            Review
          </button>
          <button type="button" className={styles.noticeButton} onClick={() => dismissReviewNotice(fileState.fileId)}>
            Not now
          </button>
        </div>
      )}
      {turnNotice && (
        <p className={styles.skillNotice} role="status">
          {turnNotice}
        </p>
      )}
    </div>
  )
}

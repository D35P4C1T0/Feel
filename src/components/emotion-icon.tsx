import { createElement, memo } from 'react'
import { emotionIcon, emotionStyle } from '@/lib/emotions'
import type { Emotion } from '@/lib/emotions'

export const EmotionIcon = memo(function EmotionIcon({ emotion }: { emotion: Emotion }) {
  return (
    <span className="emotion-icon" style={emotionStyle(emotion.color)}>
      {createElement(emotionIcon(emotion.id), { 'aria-hidden': true, size: 17 })}
    </span>
  )
})

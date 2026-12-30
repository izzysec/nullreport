import Tooltip from './ui/Tooltip'

export default function PresenceIndicator({ users, currentUserId }) {
  const others = users.filter(u => u.id !== currentUserId)
  if (others.length === 0) return null
  return (
    <div className="flex items-center -space-x-2">
      {others.slice(0, 5).map(u => (
        <Tooltip key={u.id} text={u.name}>
          <div className="w-7 h-7 rounded-full bg-lavender/15 text-lavender text-xs font-bold flex items-center justify-center border-2 border-bg cursor-default">
            {u.name.charAt(0).toUpperCase()}
          </div>
        </Tooltip>
      ))}
      {others.length > 5 && (
        <div className="w-7 h-7 rounded-full bg-surface border-2 border-bg text-text-muted text-[10px] font-bold flex items-center justify-center">
          +{others.length - 5}
        </div>
      )}
    </div>
  )
}

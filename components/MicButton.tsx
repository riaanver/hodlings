type MicButtonProps = {
  listening: boolean;
  disabled?: boolean;
  onClick: () => void;
};

export default function MicButton({ listening, disabled, onClick }: MicButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={listening ? "Stop listening" : "Start talking"}
      aria-pressed={listening}
      className="primary-action relative grid size-20 place-items-center rounded-full shadow-[0_0_0_7px_#5374ff24,0_0_0_15px_#5374ff13,0_0_48px_#395bf459] transition-transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:size-24"
    >
      {listening && (
        <span aria-hidden className="absolute inset-0 rounded-full bg-signal/25 motion-safe:animate-ping" />
      )}
      {listening ? (
        <span aria-hidden className="relative size-[30%] rounded-sm bg-white" />
      ) : (
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="relative size-[42%]"
        >
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0" />
          <path d="M12 18v3" />
        </svg>
      )}
    </button>
  );
}

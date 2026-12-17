function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen flex items-center justify-center bg-[#171717] text-white"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 rounded-full border-2 border-white/20 border-t-red-500 animate-spin" />
        <span className="text-xs uppercase tracking-[0.2em] text-gray-400">
          Loading
        </span>
      </div>
    </div>
  );
}

export default PageLoader;

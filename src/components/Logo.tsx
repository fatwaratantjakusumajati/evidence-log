interface LogoProps {
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  alt?: string;
}

export function Logo({
  size = "md",
  showText = true,
  alt = "Aristides Logistik Indonesia",
}: LogoProps) {
  const sizeClasses = { sm: "h-5", md: "h-6", lg: "h-8" }[size];

  return (
    <div className="flex items-center gap-2">
      <img className={`${sizeClasses} w-auto object-contain`} src="/aristides-logo.png" alt={alt} />
      {showText && (
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Aristides Logistik
        </div>
      )}
    </div>
  );
}

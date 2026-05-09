import logoUrl from "@/assets/perc-logo.png";

type Props = { className?: string };

export function PercLogo({ className = "" }: Props) {
  return (
    <img
      src={logoUrl}
      alt="perc.su logo"
      className={className}
      draggable={false}
    />
  );
}

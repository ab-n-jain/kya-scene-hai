import "@fontsource-variable/dm-sans";
import "@fontsource/shrikhand/latin-400.css";
import "@fontsource-variable/fraunces";
import "@fontsource/caveat/latin-700.css";
import "./globals.css";

export const metadata = {
  title: "Saturday Night Social | Scene",
  description: "A house party hosted by Riya. See the details and RSVP.",
  robots: { index: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

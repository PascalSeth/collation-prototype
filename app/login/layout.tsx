import LoginNavbar from "@/components/LoginNavbar";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
    return <>
        <LoginNavbar />
        {children}</>;
}

import { Header } from "./components/Header";
import { Profile } from "./components/Profile";
import { Skills } from "./components/Skills";
import { History } from "./components/History";
import { Footer } from "./components/Footer";

export default function Index() {
    return (
        <article>
            <Header />

            <main className="space-y-8 w-full px-4 md:max-w-screen-md md:mx-auto">
                <Profile />
                <Skills />
                <History />
            </main>

            <Footer />
        </article>
    );
}

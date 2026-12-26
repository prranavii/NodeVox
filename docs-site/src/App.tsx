import { Navbar } from './components/Navbar';
import { ProjectOverview } from './components/ProjectOverview';
import { RunLocally } from './components/RunLocally';
import { Footer } from './components/Footer';

export function App() {
  return (
    <div className="min-h-screen bg-[#080808] text-[#F5F5F5]">
      <Navbar />
      <main>
        <ProjectOverview />
        <RunLocally />
      </main>
      <Footer />
    </div>
  );
}

export default App;

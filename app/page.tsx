import ImageCompressor from '@/components/ImageCompressor';

export default function Page() {
  return (
    <main className="min-h-screen bg-[#f5f5f5] text-gray-900 font-sans p-4 md:p-8 flex flex-col">
      <div className="max-w-5xl mx-auto space-y-8 flex-1 w-full">
        <header className="text-center space-y-4 pt-8">
          <h1 className="text-4xl md:text-5xl font-light tracking-tight">
            Image <span className="font-semibold text-blue-600">Compressor</span>
          </h1>
          <p className="text-gray-500 max-w-xl mx-auto text-lg">
            Fast, secure, in-browser image compression. Optimize your images for the web with our recommended <strong className="text-blue-600 font-medium">WebP</strong> format.
          </p>
        </header>

        <ImageCompressor />
      </div>

      <footer className="mt-12 py-6 text-center text-sm font-medium tracking-wide text-gray-400">
        TOOL BY <a href="https://kreasai.com" target="_blank" rel="noopener noreferrer" className="text-gray-500 hover:text-blue-600 transition-colors">KREASAI.COM</a>
      </footer>
    </main>
  );
}

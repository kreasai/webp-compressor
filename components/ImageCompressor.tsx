'use client';

import React, { useState, useCallback, useRef } from 'react';
import { UploadCloud, FileImage, Settings, Download, X, CheckCircle2, Loader2, Archive } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';

type ImageFormat = 'image/webp' | 'image/jpeg' | 'image/png';

interface CompressedImage {
  original: File;
  compressed: File | null;
  status: 'pending' | 'compressing' | 'done' | 'error';
  errorMsg?: string;
  dimensions?: { width: number; height: number };
}

const processCropAndResize = async (file: File, aspectRatioStr: string, customW: number, customH: number): Promise<{file: File, finalW: number, finalH: number}> => {
  return new Promise((resolve) => {
    let targetRatio = 0;
    if (aspectRatioStr !== 'original') {
      const parts = aspectRatioStr.split(':');
      if (parts.length === 2) {
        targetRatio = Number(parts[0]) / Number(parts[1]);
      }
    }

    const img = new Image();
    img.onload = () => {
      let srcW = img.width;
      let srcH = img.height;
      
      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;

      // Calculate crop if an aspect ratio is selected
      if (targetRatio > 0) {
        const currentRatio = srcW / srcH;
        // Use a small epsilon for floating point comparison safeguards
        if (currentRatio > targetRatio + 0.001) {
           // image is wider than target ratio, crop width (center)
           sw = srcH * targetRatio;
           sx = (srcW - sw) / 2;
        } else if (currentRatio < targetRatio - 0.001) {
           // image is taller than target ratio, crop height (center)
           sh = srcW / targetRatio;
           sy = (srcH - sh) / 2;
        }
      }

      let destW = sw;
      let destH = sh;

      if (customW > 0 && customH > 0) {
          destW = customW;
          destH = customH;
      } else if (customW > 0) {
          destW = customW;
          destH = customW / (targetRatio > 0 ? targetRatio : (sw/sh));
      } else if (customH > 0) {
          destW = customH * (targetRatio > 0 ? targetRatio : (sw/sh));
          destH = customH;
      }

      destW = Math.round(destW);
      destH = Math.round(destH);

      const canvas = document.createElement('canvas');
      canvas.width = destW;
      canvas.height = destH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, destW, destH);
        canvas.toBlob((blob) => {
          if (blob) {
            resolve({ file: new File([blob], file.name, { type: file.type }), finalW: destW, finalH: destH });
          } else {
            resolve({ file, finalW: srcW, finalH: srcH });
          }
        }, file.type, 1);
      } else {
        resolve({ file, finalW: srcW, finalH: srcH });
      }
    };
    img.onerror = () => resolve({ file, finalW: 0, finalH: 0 });
    img.src = URL.createObjectURL(file);
  });
};

export default function ImageCompressor() {
  const [images, setImages] = useState<CompressedImage[]>([]);
  const [format, setFormat] = useState<ImageFormat>('image/webp');
  const [quality, setQuality] = useState<number>(80);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [resizeEnabled, setResizeEnabled] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<string>('original');
  const [resizeWidth, setResizeWidth] = useState<string>('');
  const [resizeHeight, setResizeHeight] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  let resizePreview = "";
  if ((resizeEnabled || aspectRatio !== 'original') && images.length > 0) {
    const first = images[0];
    if (first.dimensions) {
      let targetRatio = 0;
      if (aspectRatio !== 'original') {
        const parts = aspectRatio.split(':');
        if (parts.length === 2) {
          targetRatio = Number(parts[0]) / Number(parts[1]);
        }
      }
      
      let sw = first.dimensions.width;
      let sh = first.dimensions.height;

      if (targetRatio > 0) {
        const currentRatio = sw / sh;
        if (currentRatio > targetRatio + 0.001) {
           sw = sh * targetRatio;
        } else if (currentRatio < targetRatio - 0.001) {
           sh = sw / targetRatio;
        }
      }

      const customW = parseInt(resizeWidth) || 0;
      const customH = parseInt(resizeHeight) || 0;
      
      let destW = sw;
      let destH = sh;

      if (customW > 0 && customH > 0) {
          destW = customW;
          destH = customH;
      } else if (customW > 0) {
          destW = customW;
          destH = customW / (targetRatio > 0 ? targetRatio : (sw/sh));
      } else if (customH > 0) {
          destW = customH * (targetRatio > 0 ? targetRatio : (sw/sh));
          destH = customH;
      }

      destW = Math.round(destW);
      destH = Math.round(destH);

      if (aspectRatio !== 'original' && !customW && !customH) {
         resizePreview = `Preview (Image 1): ${destW} x ${destH} px (Cropped to ${aspectRatio})`;
      } else if (customW && customH && aspectRatio === 'original') {
         resizePreview = `Preview (Image 1): ${destW} x ${destH} px (Stretched)`;
      } else if (customW && customH && aspectRatio !== 'original') {
         resizePreview = `Preview (Image 1): ${destW} x ${destH} px (Cropped & Resized)`;
      } else {
         resizePreview = `Preview (Image 1): ${destW} x ${destH} px`;
      }
    }
  }

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const addFiles = (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter(file => file.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const newImages = imageFiles.map(file => ({
      original: file,
      compressed: null,
      status: 'pending' as const,
    }));

    setImages(prev => [...prev, ...newImages]);

    newImages.forEach(img => {
      const tempImg = new Image();
      tempImg.onload = () => {
        setImages(current => current.map(c => 
          c.original === img.original 
            ? { ...c, dimensions: { width: tempImg.width, height: tempImg.height } }
            : c
        ));
      };
      tempImg.src = URL.createObjectURL(img.original);
    });
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  }, []);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFiles(e.target.files);
    }
    // Reset input so the same files can be selected again if needed
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  };

  const clearAll = () => {
    setImages([]);
  };

  const compressImages = async () => {
    if (images.length === 0) return;
    setIsCompressing(true);

    const updatedImages = [...images];
    
    for (let i = 0; i < updatedImages.length; i++) {
      if (updatedImages[i].status === 'done') continue; // Skip already compressed

      updatedImages[i].status = 'compressing';
      setImages([...updatedImages]);

      try {
        let sourceFile = updatedImages[i].original;
        let requiresCanvas = false;
        let customW = 0;
        let customH = 0;

        if (aspectRatio !== 'original') {
            requiresCanvas = true;
        }

        if (resizeEnabled && (resizeWidth || resizeHeight)) {
            requiresCanvas = true;
            if (resizeWidth) customW = parseInt(resizeWidth);
            if (resizeHeight) customH = parseInt(resizeHeight);
        }

        if (requiresCanvas) {
            const result = await processCropAndResize(sourceFile, aspectRatio, customW, customH);
            sourceFile = result.file;
        }

        const options: any = {
          maxSizeMB: 5,
          useWebWorker: true,
          fileType: format,
          initialQuality: quality / 100,
          maxWidthOrHeight: requiresCanvas ? 8192 : 4096 // Keep huge if Canvas already resized it
        };

        const compressedFile = await imageCompression(sourceFile, options);
        
        // Sometimes compression makes it larger if original was already highly optimized
        // But since we might be converting formats (e.g. to webp), we'll keep the new one anyway
        // unless it's the same format and larger.
        let finalFile = compressedFile;
        if (updatedImages[i].original.type === format && compressedFile.size > updatedImages[i].original.size) {
            finalFile = updatedImages[i].original;
        }

        // Rename file extension if format changed
        const extension = format === 'image/webp' ? '.webp' : format === 'image/jpeg' ? '.jpg' : '.png';
        const originalName = updatedImages[i].original.name;
        const baseName = originalName.substring(0, originalName.lastIndexOf('.')) || originalName;
        const newFileName = `${baseName}${extension}`;
        
        const renamedFile = new File([finalFile], newFileName, { type: format });

        updatedImages[i].compressed = renamedFile;
        updatedImages[i].status = 'done';
      } catch (error) {
        console.error("Compression error:", error);
        updatedImages[i].status = 'error';
        updatedImages[i].errorMsg = 'Failed to compress';
      }
      
      setImages([...updatedImages]);
    }

    setIsCompressing(false);
  };

  const downloadAll = async () => {
    const doneImages = images.filter(img => img.status === 'done' && img.compressed);
    if (doneImages.length === 0) return;

    if (doneImages.length === 1) {
      // Single file download
      saveAs(doneImages[0].compressed!, doneImages[0].compressed!.name);
    } else {
      // Batch zip download
      const zip = new JSZip();
      doneImages.forEach(img => {
        zip.file(img.compressed!.name, img.compressed!);
      });
      
      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, 'compressed_images.zip');
    }
  };

  const formatBytes = (bytes: number, decimals = 2) => {
    if (!+bytes) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
  };

  const allDone = images.length > 0 && images.every(img => img.status === 'done' || img.status === 'error');
  const hasPending = images.some(img => img.status === 'pending');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Left Column: Settings & Actions */}
      <div className="lg:col-span-1 space-y-6">
        <div className="bg-white rounded-2xl p-6 shadow-[0_2px_8px_rgba(0,0,0,0.04)] border border-gray-100">
          <div className="flex items-center gap-2 mb-6">
            <Settings className="w-5 h-5 text-gray-500" />
            <h2 className="text-lg font-medium">Settings</h2>
          </div>

          <div className="space-y-6">
            {/* Format Selection */}
            <div className="space-y-3">
              <label className="text-sm font-medium text-gray-700">Output Format</label>
              <div className="grid grid-cols-3 gap-2">
                {(['image/webp', 'image/jpeg', 'image/png'] as const).map((f) => {
                  const label = f.split('/')[1].toUpperCase();
                  const isSelected = format === f;
                  return (
                    <button
                      key={f}
                      onClick={() => {
                        setFormat(f);
                        // Reset status of all images so they can be re-compressed
                        setImages(prev => prev.map(img => ({ ...img, status: 'pending', compressed: null })));
                      }}
                      className={cn(
                        "py-2 text-sm font-medium rounded-xl border transition-all duration-200",
                        isSelected 
                          ? "bg-blue-50 border-blue-200 text-blue-700 shadow-sm" 
                          : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {format === 'image/webp' && (
                <p className="text-xs text-blue-600 mt-1">✨ Recommended for best web performance</p>
              )}
            </div>

            {/* Quality Slider */}
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <label className="text-sm font-medium text-gray-700">Quality</label>
                <span className="text-sm font-mono text-gray-500">{quality}%</span>
              </div>
              <input 
                type="range" 
                min="10" 
                max="100" 
                step="1"
                value={quality}
                onChange={(e) => {
                  setQuality(parseInt(e.target.value));
                  setImages(prev => prev.map(img => ({ ...img, status: 'pending', compressed: null })));
                }}
                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
              <div className="flex justify-between text-xs text-gray-400">
                <span>Smaller File</span>
                <span>Better Quality</span>
              </div>
            </div>

            {/* Crop & Resize Section */}
            <div className="space-y-3 pt-4 border-t border-gray-100">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-gray-700">Crop & Resize</label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={resizeEnabled} onChange={(e) => {
                    setResizeEnabled(e.target.checked);
                    if (!e.target.checked) setAspectRatio('original');
                    setImages(prev => prev.map(img => ({ ...img, status: 'pending', compressed: null })));
                  }} />
                  <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              {resizeEnabled && (
                <div className="space-y-4 mt-3 animate-in fade-in slide-in-from-top-2 duration-200">
                  {/* Aspect Ratio Selector */}
                  <div className="space-y-2">
                    <label className="text-xs text-gray-500 block">Aspect Ratio</label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'original', label: 'Original' },
                        { id: '1:1', label: '1:1' },
                        { id: '4:3', label: '4:3' },
                        { id: '16:9', label: '16:9' },
                        { id: '3:4', label: '3:4' },
                        { id: '9:16', label: '9:16' }
                      ].map((ratio) => (
                         <button
                           key={ratio.id}
                           onClick={() => {
                             setAspectRatio(ratio.id);
                             setImages(prev => prev.map(img => ({ ...img, status: 'pending', compressed: null })));
                           }}
                           className={cn(
                             "px-2 py-1 text-[11px] rounded transition-colors border",
                             aspectRatio === ratio.id 
                               ? "bg-blue-50 border-blue-200 text-blue-700 font-medium" 
                               : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
                           )}
                         >
                           {ratio.label}
                         </button>
                      ))}
                    </div>
                  </div>

                  {/* Width & Height */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Width (px)</label>
                      <div className="relative">
                        <input 
                          type="number" 
                          min="1"
                          value={resizeWidth}
                          onChange={(e) => {
                            setResizeWidth(e.target.value);
                            setImages(prev => prev.map(img => ({ ...img, status: 'pending', compressed: null })));
                          }}
                          placeholder="Auto"
                          className="w-full border border-gray-200 rounded-lg pl-3 pr-8 py-2 text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-400 outline-none transition-all"
                        />
                        <span className="absolute right-3 top-2 text-xs text-gray-400">W</span>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 mb-1 block">Height (px)</label>
                      <div className="relative">
                        <input 
                          type="number" 
                          min="1"
                          value={resizeHeight}
                          onChange={(e) => {
                            setResizeHeight(e.target.value);
                            setImages(prev => prev.map(img => ({ ...img, status: 'pending', compressed: null })));
                          }}
                          placeholder="Auto"
                          className="w-full border border-gray-200 rounded-lg pl-3 pr-8 py-2 text-sm focus:ring-2 focus:ring-blue-100 focus:border-blue-400 outline-none transition-all"
                        />
                        <span className="absolute right-3 top-2 text-xs text-gray-400">H</span>
                      </div>
                    </div>
                  </div>
                  
                  <p className="text-[11px] text-gray-500 leading-tight">
                    {resizeWidth && resizeHeight && aspectRatio === 'original'
                      ? "Both filled: Images will be stretched to exact size."
                      : resizeWidth && resizeHeight && aspectRatio !== 'original'
                      ? "Images will be center-cropped to the ratio, then resized."
                      : "Leave one or both empty to automatically calculate dimensions."}
                  </p>
                  
                  {resizePreview && (
                    <p className="text-[11px] font-medium text-blue-600 bg-blue-50 px-2 py-1.5 rounded inline-block w-full">
                      {resizePreview}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-3">
          <button
            onClick={compressImages}
            disabled={images.length === 0 || !hasPending || isCompressing}
            className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 disabled:cursor-not-allowed text-white rounded-xl font-medium transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            {isCompressing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Compressing...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5" />
                Compress {images.length > 0 && hasPending ? `${images.filter(i => i.status === 'pending').length} Images` : ''}
              </>
            )}
          </button>

          <button
            onClick={downloadAll}
            disabled={!allDone || images.length === 0}
            className="w-full py-3.5 px-4 bg-white border border-gray-200 hover:bg-gray-50 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed text-gray-800 rounded-xl font-medium transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            {images.length > 1 ? <Archive className="w-5 h-5" /> : <Download className="w-5 h-5" />}
            Download {images.length > 1 ? 'ZIP' : 'Image'}
          </button>
        </div>
      </div>

      {/* Right Column: Dropzone & File List */}
      <div className="lg:col-span-2 space-y-6">
        {/* Dropzone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-200 flex flex-col items-center justify-center min-h-[200px]",
            isDragging 
              ? "border-blue-500 bg-blue-50" 
              : "border-gray-300 bg-white hover:border-blue-400 hover:bg-gray-50"
          )}
        >
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileInput} 
            className="hidden" 
            multiple 
            accept="image/*" 
          />
          <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mb-4">
            <UploadCloud className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-1">Drag & drop images here</h3>
          <p className="text-sm text-gray-500">or click to browse from your computer</p>
          <p className="text-xs text-gray-400 mt-4">Supports JPG, PNG, WEBP, etc.</p>
        </div>

        {/* File List */}
        {images.length > 0 && (
          <div className="bg-white rounded-2xl shadow-[0_2px_8px_rgba(0,0,0,0.04)] border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <h3 className="font-medium text-gray-800">
                Selected Images <span className="text-gray-500 font-normal text-sm ml-2">({images.length})</span>
              </h3>
              <button 
                onClick={clearAll}
                className="text-sm text-red-600 hover:text-red-700 font-medium px-3 py-1 rounded-md hover:bg-red-50 transition-colors"
              >
                Clear All
              </button>
            </div>
            
            <div className="divide-y divide-gray-100 max-h-[500px] overflow-y-auto">
              <AnimatePresence>
                {images.map((img, index) => (
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    key={`${img.original.name}-${index}`}
                    className="p-4 flex items-center gap-4 hover:bg-gray-50 transition-colors"
                  >
                    <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center shrink-0">
                      <FileImage className="w-6 h-6 text-gray-400" />
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {img.original.name}
                      </p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                        <span>{formatBytes(img.original.size)}</span>
                        
                        {img.status === 'done' && img.compressed && (
                          <>
                            <span className="text-gray-300">→</span>
                            <span className="font-medium text-green-600">
                              {formatBytes(img.compressed.size)}
                            </span>
                            <span className="text-gray-300">|</span>
                            <span className="text-green-600 bg-green-50 px-1.5 py-0.5 rounded font-medium">
                              -{Math.round((1 - img.compressed.size / img.original.size) * 100)}%
                            </span>
                          </>
                        )}
                        
                        {img.status === 'compressing' && (
                          <span className="text-blue-600 flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" /> Compressing...
                          </span>
                        )}
                        
                        {img.status === 'error' && (
                          <span className="text-red-500">{img.errorMsg}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {img.status === 'done' && img.compressed && (
                        <button
                          onClick={() => saveAs(img.compressed!, img.compressed!.name)}
                          className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Download single image"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => removeImage(index)}
                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Remove image"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

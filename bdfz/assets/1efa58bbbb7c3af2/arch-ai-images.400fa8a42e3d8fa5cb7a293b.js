/* Arch Dev Tools 源码注释 · Arch 2.0.10 本地模块，资源路径 /assets/1efa58bbbb7c3af2/arch-ai-images.400fa8a42e3d8fa5cb7a293b.js。 · SHA-256 400fa8a42e3d8fa5cb7a293bbe20549c31ed45ad2c096b44821b82e083e6d2c0 */

            /* Arch beta 6 lightweight: browser-native image decoding and canvas resizing only. */
            ( () => {
                const MAX_PIXELS = 64000000;
                const MAX_DATA_URL = 3500000;
                const isImage = file => /^image\//i.test(file.type || '') || /\.(png|jpe?g|heif|heic|gif|bmp|webp|avif|svg|ico|tiff?|jxl|psd|raw)$/i.test(file.name || '');
                function checkSize(width, height) {
                    if (!width || !height || width * height > MAX_PIXELS)
                        throw new Error('图片尺寸过大或无效（最多 6400 万像素）');
                }
                function encode(source, width, height, preferPNG, annotation=false) {
                    checkSize(width, height);
                    const canvas = document.createElement('canvas');
                    const ctx = canvas.getContext('2d');
                    let ratio = annotation ? 1 : Math.min(1, 1600 / Math.max(width, height));
                    try {
                        for (let attempt = 0; attempt < 12; attempt++,
                        ratio *= 0.75) {
                            canvas.width = Math.max(1, Math.round(width * ratio));
                            canvas.height = Math.max(1, Math.round(height * ratio));
                            if (preferPNG) {
                                ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
                                const png = canvas.toDataURL('image/png');
                                if (annotation || png.length <= MAX_DATA_URL)
                                    return png;
                            }
                            ctx.fillStyle = '#fff';
                            ctx.fillRect(0, 0, canvas.width, canvas.height);
                            ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
                            const jpeg = canvas.toDataURL('image/jpeg', annotation ? 0.94 : 0.86);
                            if (annotation || jpeg.length <= MAX_DATA_URL)
                                return jpeg;
                        }
                        throw new Error('图片转换后仍超出接口大小限制');
                    } finally {
                        canvas.width = canvas.height = 1;
                    }
                }
                async function normalize(file, annotation=false) {
                    if (file.size > (annotation ? 64 : 8) * 1024 * 1024)
                        throw new Error(annotation ? '图片超过 64MB' : '文件超过 8MB');
                    const url = URL.createObjectURL(file);
                    const img = new Image();
                    try {
                        img.src = url;
                        try {
                            await img.decode();
                        } catch (error) {
                            throw ArchMediaCompatibility.unsupported(error);
                        }
                        return encode(img, img.naturalWidth, img.naturalHeight, annotation || /image\/png/i.test(file.type) || /\.png$/i.test(file.name), annotation);
                    } finally {
                        URL.revokeObjectURL(url);
                    }
                }
                async function forAnnotation(file) {
                    return ArchMediaCompatibility.annotationImage(file);
                }
                window.ArchAIImages = Object.freeze({
                    isImage,
                    normalize,
                    forAnnotation
                });
            }
            )();
        
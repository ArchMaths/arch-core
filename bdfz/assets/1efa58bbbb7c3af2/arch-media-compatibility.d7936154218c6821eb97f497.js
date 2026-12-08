/* Arch Dev Tools 源码注释 · Arch 2.0.10 本地模块，资源路径 /assets/1efa58bbbb7c3af2/arch-media-compatibility.d7936154218c6821eb97f497.js。 · SHA-256 d7936154218c6821eb97f49744736fb5a88bcba61f6982513e0285bc9e94bdb6 */

            /* Shared media validation and Arch notification error identity. */
            ( () => {
                function unsupported(cause) {
                    const error = new Error('媒体格式不兼容');
                    error.code = 'ARCH_MEDIA_FORMAT';
                    if (cause)
                        error.cause = cause;
                    return error;
                }
                async function validateImage(source) {
                    const image = new Image();
                    image.src = source;
                    try {
                        await image.decode();
                        if (!image.naturalWidth || !image.naturalHeight)
                            throw unsupported();
                        return image;
                    } catch (error) {
                        throw unsupported(error);
                    }
                }
                async function annotationImage(file) {
                    const source = await new Promise( (resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result);
                        reader.onerror = () => reject(new Error('图片读取失败'));
                        reader.readAsDataURL(file);
                    }
                    );
                    const image = await validateImage(source);
                    if (source.startsWith('data:image/'))
                        return source;
                    // A valid image may arrive without a MIME type; give the archive a usable image MIME.
                    const canvas = document.createElement('canvas');
                    try {
                        canvas.width = image.naturalWidth;
                        canvas.height = image.naturalHeight;
                        canvas.getContext('2d').drawImage(image, 0, 0);
                        return canvas.toDataURL('image/png');
                    } finally {
                        canvas.width = canvas.height = 1;
                    }
                }
                window.ArchMediaCompatibility = Object.freeze({
                    unsupported,
                    validateImage,
                    annotationImage,
                    isUnsupported: error => error?.code === 'ARCH_MEDIA_FORMAT'
                });
            }
            )();
        
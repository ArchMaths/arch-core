/* Arch Dev Tools 源码注释 · 批注媒体的加载、渲染以及存档兼容桥接。 · SHA-256 defd3f8714f2dfec6a74e24d293d0de7eb4e1cb65da6c35b70871c5f13e01f39 */

            /* Lightweight annotation audio: validate native decoding, preserve the original bytes. */
            ( () => {
                let audioQueue = Promise.resolve();
                function readDataURL(file) {
                    return new Promise( (resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(reader.result);
                        reader.onerror = () => reject(new Error('附件读取失败'));
                        reader.readAsDataURL(file);
                    }
                    );
                }
                function loadAudio(source) {
                    return new Promise( (resolve, reject) => {
                        const audio = new Audio();
                        const timer = setTimeout( () => finish(new Error('音频读取超时')), 15000);
                        const finish = error => {
                            clearTimeout(timer);
                            audio.oncanplay = audio.onerror = null;
                            if (error) {
                                audio.removeAttribute('src');
                                audio.load();
                                reject(error);
                            } else
                                resolve(audio);
                        }
                        ;
                        audio.preload = 'auto';
                        audio.oncanplay = () => finish();
                        audio.onerror = () => finish(ArchMediaCompatibility.unsupported());
                        audio.src = source;
                    }
                    );
                }
                async function prepareAudio(file) {
                    const source = await readDataURL(file);
                    const audio = await loadAudio(source);
                    audio.removeAttribute('src');
                    audio.load();
                    return source;
                }
                function audio(file) {
                    const result = audioQueue.then( () => prepareAudio(file));
                    audioQueue = result.catch( () => {}
                    );
                    return result;
                }
                async function fromDataURL(source, name) {
                    const response = await fetch(source);
                    const blob = await response.blob();
                    return new File([blob],name || 'attachment',{
                        type: blob.type
                    });
                }
                window.ArchAnnotationMedia = Object.freeze({
                    audio,
                    loadAudio,
                    readDataURL,
                    fromDataURL
                });
            }
            )();
        
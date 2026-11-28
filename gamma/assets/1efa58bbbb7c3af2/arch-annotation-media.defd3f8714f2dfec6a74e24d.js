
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
        
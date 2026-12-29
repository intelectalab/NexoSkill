<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Para que un curso use el editor visual en lo que solo se mira. */
interface Scenes
{
    /**
     * Deja solo lo que es de una lámina y comprueba que sus fotos estén en la biblioteca. Si algo está mal, se detiene
     * y lo dice en su campo. Se llama dentro de la transacción que la guarda: así nadie borra una foto mientras tanto.
     *
     * @param  array<array-key, mixed>  $scene
     * @param  string  $field  dónde está en el formulario, como «cover» o «slides.2»
     * @param  list<string>  $fields  los datos que se pueden poner en ella, como el nombre en un certificado
     * @return array<string, mixed>
     */
    public function clean(array $scene, string $field, array $fields = []): array;

    /**
     * Completa cada foto con su enlace para quien hace la petición, su descripción y a quién se debe. El enlace vence:
     * no se guarda.
     *
     * @param  array<array-key, mixed>  $scenes  una o varias, estén donde estén
     * @param  bool  $open  para la página que se ve sin cuenta: sus fotos se piden ahí
     * @return array<array-key, mixed> lo mismo, con las fotos completas
     */
    public function linked(array $scenes, bool $open = false): array;
}
